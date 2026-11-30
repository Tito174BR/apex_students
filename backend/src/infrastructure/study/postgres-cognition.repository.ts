import type { AccountRole } from '../../core/ports/auth-repository.js';
import type {
  CognitionAccount,
  CognitionRepository,
  StoredMisconception,
} from '../../core/ports/cognition-repository.js';
import type {
  ConfirmMisconceptionInput,
  MisconceptionStatus,
} from '../../core/study/misconception.js';
import type {
  StudyDecision,
  StudySignals,
} from '../../core/study/study-decision.js';
import type {
  RawSqlClient,
  RlsDatabaseContext,
} from '../../platform/database/rls-database-context.js';

interface MisconceptionRow {
  id: string;
  concept_id: string;
  description: string;
  status: MisconceptionStatus;
  evidence_count: number;
  confidence: string | number;
  created_at: Date | string;
  updated_at: Date | string;
}

const RETURNING = `RETURNING id, concept_id, description, status, evidence_count,
                   confidence, created_at, updated_at`;

// As políticas de cognition.* (001) limitam cada linha ao aluno da sessão.
export class PostgresCognitionRepository implements CognitionRepository {
  constructor(private readonly db: RlsDatabaseContext) {}

  recordDecision(
    account: CognitionAccount,
    sessionId: string,
    signals: StudySignals,
    decision: StudyDecision,
  ) {
    return this.asStudent(account, async (client) => {
      const session = await client.query<{ id: string }>(
        `SELECT id FROM learning.study_sessions
          WHERE id = $1 AND student_id = $2`,
        [sessionId, account.id],
      );
      if (!session.rows[0]) return null;
      const result = await client.query<{ id: string }>(
        `INSERT INTO cognition.decisions
           (student_id, session_id, decision_type, decision, reason, policy,
            confidence, evidence)
         VALUES ($1, $2, 'NEXT_ACTIVITY', $3::jsonb, $4, $5, $6, $7::jsonb)
         RETURNING id`,
        [
          account.id,
          sessionId,
          JSON.stringify(decision),
          decision.reason,
          decision.policy,
          decision.confidence,
          JSON.stringify([signals]),
        ],
      );
      return { id: result.rows[0]!.id, decision };
    });
  }

  async confirmMisconception(
    account: CognitionAccount,
    input: ConfirmMisconceptionInput,
  ): Promise<StoredMisconception | null> {
    try {
      return await this.asStudent(account, async (client) => {
        const existing = await client.query<{ id: string }>(
          `SELECT id FROM cognition.misconceptions
            WHERE student_id = $1 AND concept_id = $2
              AND lower(description) = lower($3)
            ORDER BY updated_at DESC
            LIMIT 1 FOR UPDATE`,
          [account.id, input.conceptId, input.description],
        );
        const result = existing.rows[0]
          ? await client.query<MisconceptionRow>(
              `UPDATE cognition.misconceptions
                  SET status = 'CONFIRMED', evidence_count = evidence_count + 1,
                      confidence = greatest(confidence, $3), resolved_at = NULL
                WHERE id = $1 AND student_id = $2
               ${RETURNING}`,
              [existing.rows[0].id, account.id, input.confidence],
            )
          : await client.query<MisconceptionRow>(
              `INSERT INTO cognition.misconceptions
                 (student_id, concept_id, description, status, confidence)
               VALUES ($1, $2, $3, 'CONFIRMED', $4)
               ${RETURNING}`,
              [
                account.id,
                input.conceptId,
                input.description,
                input.confidence,
              ],
            );
        return toStored(result.rows[0]!);
      });
    } catch (error) {
      // 23503: conceito inexistente. Outros erros de banco seguem como 500.
      if (postgresCode(error) === '23503') return null;
      throw error;
    }
  }

  updateMisconceptionStatus(
    account: CognitionAccount,
    id: string,
    status: Exclude<MisconceptionStatus, 'CONFIRMED'>,
    allowedCurrent: readonly MisconceptionStatus[],
  ) {
    return this.asStudent(account, async (client) => {
      const result = await client.query<MisconceptionRow>(
        `UPDATE cognition.misconceptions
            SET status = $3,
                resolved_at = CASE WHEN $3 = 'RESOLVED' THEN now() ELSE NULL END
          WHERE id = $1 AND student_id = $2
            AND status = ANY($4::cognition.misconception_status[])
         ${RETURNING}`,
        [id, account.id, status, [...allowedCurrent]],
      );
      return result.rows[0] ? toStored(result.rows[0]) : null;
    });
  }

  private asStudent<T>(
    account: CognitionAccount,
    operation: (client: RawSqlClient) => Promise<T>,
  ): Promise<T> {
    return this.db.runAsUser(
      account.id,
      account.role as AccountRole,
      operation,
    );
  }
}

function toStored(row: MisconceptionRow): StoredMisconception {
  return {
    id: row.id,
    conceptId: row.concept_id,
    description: row.description,
    status: row.status,
    evidenceCount: row.evidence_count,
    confidence: Number(row.confidence),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

/** Sequelize embrulha o erro do driver em `parent`/`original`. */
function postgresCode(error: unknown): string | undefined {
  for (const candidate of [
    error,
    (error as { parent?: unknown } | null)?.parent,
    (error as { original?: unknown } | null)?.original,
  ]) {
    const code = (candidate as { code?: unknown } | null | undefined)?.code;
    if (typeof code === 'string') return code;
  }
  return undefined;
}
