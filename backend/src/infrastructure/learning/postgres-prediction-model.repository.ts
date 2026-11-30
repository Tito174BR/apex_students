import type {
  PredictionModelRepository,
  PredictionModelSummary,
} from '../../core/ports/prediction-model-repository.js';
import {
  CORRECTNESS_MODEL_KIND,
  assertModel,
  type CorrectnessSample,
  type LogisticModel,
  type TrainingReport,
} from '../../core/study/correctness-model.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';
import type {
  RawSqlClient,
  RlsDatabaseContext,
} from '../../platform/database/rls-database-context.js';

interface ModelRow {
  version: string;
  features: string[];
  bias: number;
  weights: number[];
}

interface SummaryRow {
  version: string;
  status: PredictionModelSummary['status'];
  metrics: PredictionModelSummary['metrics'];
  trained_at: Date | string;
  promoted_at: Date | string | null;
  promoted_by: string | null;
}

interface SampleRow {
  completed_at: Date | string;
  correct: number;
  total: number;
  sessions: number | string;
  mastery: string | number | null;
  review_stage: number | null;
  last_studied_at: Date | string | null;
  next_review_at: Date | string | null;
}

export class PostgresPredictionModelRepository implements PredictionModelRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  async active(): Promise<LogisticModel | null> {
    const { rows } = await this.database.runAsService((client) =>
      client.query<ModelRow>(
        `SELECT version, features, bias, weights
           FROM learning.prediction_models
          WHERE kind = $1 AND status = 'ACTIVE'`,
        [CORRECTNESS_MODEL_KIND],
      ),
    );
    const row = rows[0];
    if (!row) return null;
    const model = {
      ...row,
      bias: Number(row.bias),
      weights: row.weights.map(Number),
    };
    assertModel(model);
    return model;
  }

  async list(): Promise<PredictionModelSummary[]> {
    const { rows } = await this.database.runAsService((client) =>
      client.query<SummaryRow>(
        `SELECT version, status, metrics, trained_at, promoted_at, promoted_by
           FROM learning.prediction_models
          WHERE kind = $1
          ORDER BY trained_at DESC, version
          LIMIT 100`,
        [CORRECTNESS_MODEL_KIND],
      ),
    );
    return rows.map((row) => ({
      version: row.version,
      status: row.status,
      metrics: row.metrics,
      trainedAt: iso(row.trained_at)!,
      promotedAt: iso(row.promoted_at),
      promotedBy: row.promoted_by,
    }));
  }

  /** O estado antes de cada sessão é o resultado gravado da sessão anterior do mesmo aluno/assunto. */
  async trainingSamples(): Promise<CorrectnessSample[]> {
    const { rows } = await this.database.runAsService((client) =>
      client.query<SampleRow>(
        `SELECT completed_at, correct, total, sessions, mastery, review_stage,
                last_studied_at, next_review_at
           FROM (
             SELECT completed_at,
                    correct_answers - guessed_answers AS correct,
                    total_questions AS total,
                    ROW_NUMBER() OVER w - 1 AS sessions,
                    LAG(resulting_mastery) OVER w AS mastery,
                    LAG(resulting_review_stage) OVER w AS review_stage,
                    LAG(completed_at) OVER w AS last_studied_at,
                    LAG(resulting_next_review_at) OVER w AS next_review_at
               FROM learning.session_outcomes
             WINDOW w AS (PARTITION BY student_id, topic_id ORDER BY completed_at, created_at, id)
           ) s
          WHERE total > 0
          ORDER BY completed_at`,
      ),
    );
    return rows.map((row) => ({
      at: iso(row.completed_at)!,
      correct: row.correct,
      total: row.total,
      before:
        Number(row.sessions) === 0
          ? null
          : {
              mastery: Number(row.mastery),
              sessions: Number(row.sessions),
              reviewStage: row.review_stage ?? 0,
              lastStudiedAt: iso(row.last_studied_at),
              nextReviewAt: iso(row.next_review_at),
            },
    }));
  }

  async saveCandidate(
    report: TrainingReport,
    adminId: string | null,
    reason: string,
  ): Promise<void> {
    const { model, ...metrics } = report;
    assertModel(model);
    await this.database.runAsService(async (client) => {
      await client.query(
        `INSERT INTO learning.prediction_models(version, kind, features, bias, weights, metrics)
         VALUES ($1, $2, $3::jsonb, $4, $5::jsonb, $6::jsonb)`,
        [
          model.version,
          CORRECTNESS_MODEL_KIND,
          JSON.stringify(model.features),
          model.bias,
          JSON.stringify(model.weights),
          JSON.stringify(metrics),
        ],
      );
      await audit(
        client,
        adminId,
        'TRAIN_PREDICTION_MODEL',
        model.version,
        reason,
      );
    });
  }

  async promote(
    version: string,
    adminId: string,
    reason: string,
  ): Promise<void> {
    if (!UUID_PATTERN.test(adminId)) throw new Error('invalid admin id');
    await this.database.runAsService(async (client) => {
      const admin = await client.query(
        `SELECT 1 FROM identity.users WHERE id = $1 AND role = 'ADMIN' AND status = 'ACTIVE'`,
        [adminId],
      );
      if (admin.rowCount === 0)
        throw new Error('promotion requires an active ADMIN account');
      const candidate = await client.query<{ eligible: boolean }>(
        `SELECT (metrics->>'eligible')::boolean AS eligible
           FROM learning.prediction_models
          WHERE version = $1 AND kind = $2 AND status = 'CANDIDATE'
          FOR UPDATE`,
        [version, CORRECTNESS_MODEL_KIND],
      );
      if (!candidate.rows[0]) throw new Error('candidate model not found');
      if (!candidate.rows[0].eligible) {
        throw new Error('candidate did not beat the baseline on the holdout');
      }
      await client.query(
        `UPDATE learning.prediction_models SET status = 'RETIRED'
          WHERE kind = $1 AND status = 'ACTIVE'`,
        [CORRECTNESS_MODEL_KIND],
      );
      await client.query(
        `UPDATE learning.prediction_models
            SET status = 'ACTIVE', promoted_at = now(), promoted_by = $2
          WHERE version = $1`,
        [version, adminId],
      );
      await audit(client, adminId, 'PROMOTE_PREDICTION_MODEL', version, reason);
    });
  }
}

function audit(
  client: RawSqlClient,
  adminId: string | null,
  action: string,
  version: string,
  reason: string,
): Promise<unknown> {
  return client.query(
    `INSERT INTO platform.admin_actions (admin_id, action, target_type, target_id, reason)
     VALUES ($1, $2, 'PREDICTION_MODEL', $3, $4)`,
    [adminId, action, version, reason],
  );
}

function iso(value: Date | string | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}
