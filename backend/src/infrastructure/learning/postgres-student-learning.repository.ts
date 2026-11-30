import type { AccountRole } from '../../core/ports/auth-repository.js';
import type {
  CompleteSessionInput,
  SaveSessionResult,
  StoredTopicProgress,
  StudentLearningRepository,
  StudyTopic,
  StudyTopicChoice,
} from '../../core/ports/student-learning-repository.js';
import type { SessionRecord } from '../../core/study/progress-summary.js';
import type { TopicProgress } from '../../core/study/topic-progress.js';
import {
  type RawSqlClient,
  RlsDatabaseContext,
} from '../../platform/database/rls-database-context.js';

interface ProgressRow {
  topic_id: string;
  status: TopicProgress['status'];
  mastery: string | number;
  sessions: number;
  review_stage: number;
  last_studied_at: Date | string | null;
  next_review_at: Date | string | null;
  version: number;
}

export class PostgresStudentLearningRepository implements StudentLearningRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  /** O trilho só tem os assuntos escolhidos (BR-STUDY-012). */
  async listStudyTopics(
    userId: string,
    role: AccountRole,
    studentObjectiveId?: string,
  ): Promise<{ studentObjectiveId: string | null; topics: StudyTopic[] }> {
    const choices = await this.listTopicChoices(
      userId,
      role,
      studentObjectiveId,
    );
    return {
      studentObjectiveId: choices.studentObjectiveId,
      topics: choices.topics
        .filter(({ selected }) => selected)
        .map(({ selected: _selected, ...topic }) => topic),
    };
  }

  listTopicChoices(
    userId: string,
    role: AccountRole,
    studentObjectiveId?: string,
  ): Promise<{
    studentObjectiveId: string | null;
    topics: StudyTopicChoice[];
  }> {
    return this.database.runAsUser(userId, role, async (client) => {
      const objectiveId =
        studentObjectiveId ?? (await currentObjectiveId(client, userId));
      if (!objectiveId) return { studentObjectiveId: null, topics: [] };

      const result = await client.query<{
        id: string;
        topic: string;
        discipline_id: string;
        discipline: string;
        unit_order: number;
        topic_order: number;
        selected: boolean;
        possible: boolean;
      }>(
        `SELECT t.id, t.name AS topic, s.id AS discipline_id,
                s.name AS discipline, ot.unit_order, ot.topic_order,
                NOT (t.id = ANY(so.excluded_topic_ids)) AS selected,
                coalesce(pt.possible, false) AS possible
           FROM learning.student_objectives so
           JOIN learning.objectives ob ON ob.id = so.objective_id
           JOIN learning.objective_topics ot ON ot.objective_id = so.objective_id
           JOIN catalog.topics t ON t.id = ot.topic_id AND t.active
           JOIN catalog.subjects s ON s.id = t.subject_id AND s.active
           -- BR-CONTENT-012: "possível" é do programa de onde o objetivo veio.
           LEFT JOIN catalog.program_topics pt
             ON pt.program_id = ob.program_id AND pt.topic_id = t.id
          WHERE so.id = $1 AND so.student_id = $2 AND so.active
          ORDER BY ot.unit_order, ot.topic_order, t.name`,
        [objectiveId, userId],
      );
      if (result.rows.length === 0) {
        const owns = await client.query(
          `SELECT 1 FROM learning.student_objectives
            WHERE id = $1 AND student_id = $2 AND active`,
          [objectiveId, userId],
        );
        if (owns.rowCount === 0) throw new Error('student objective not found');
      }
      return {
        studentObjectiveId: objectiveId,
        topics: result.rows.map((row) => ({
          id: row.id,
          topic: row.topic,
          disciplineId: row.discipline_id,
          discipline: row.discipline,
          unitOrder: row.unit_order,
          topicOrder: row.topic_order,
          selected: row.selected,
          ...(row.possible ? { possible: true as const } : {}),
        })),
      };
    });
  }

  async saveExcludedTopics(
    userId: string,
    role: AccountRole,
    studentObjectiveId: string,
    excludedTopicIds: readonly string[],
  ): Promise<void> {
    await this.database.runAsUser(userId, role, (client) =>
      client.query(
        `UPDATE learning.student_objectives
            SET excluded_topic_ids = $3::uuid[], updated_at = now()
          WHERE id = $1 AND student_id = $2 AND active`,
        [studentObjectiveId, userId, [...excludedTopicIds]],
      ),
    );
  }

  listProgress(
    userId: string,
    role: AccountRole,
    topicIds?: readonly string[],
  ): Promise<StoredTopicProgress[]> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<ProgressRow>(
        `SELECT topic_id, status, mastery, sessions, review_stage,
                last_studied_at, next_review_at, version
           FROM learning.topic_progress
          WHERE student_id = $1
            AND ($2::uuid[] IS NULL OR topic_id = ANY($2::uuid[]))
          ORDER BY updated_at DESC`,
        [userId, topicIds?.length ? [...topicIds] : null],
      );
      return result.rows.map(mapProgress);
    });
  }

  findProgress(
    userId: string,
    role: AccountRole,
    topicId: string,
  ): Promise<StoredTopicProgress | null> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<ProgressRow>(
        `SELECT topic_id, status, mastery, sessions, review_stage,
                last_studied_at, next_review_at, version
           FROM learning.topic_progress
          WHERE student_id = $1 AND topic_id = $2`,
        [userId, topicId],
      );
      return result.rows[0] ? mapProgress(result.rows[0]) : null;
    });
  }

  saveSessionOutcome(
    userId: string,
    role: AccountRole,
    expectedVersion: number,
    progress: TopicProgress,
    input: CompleteSessionInput,
  ): Promise<SaveSessionResult> {
    return this.database.runAsUser(userId, role, async (client) => {
      const existing = await existingOutcome(
        client,
        userId,
        input.idempotencyKey,
      );
      if (existing) return { kind: 'EXISTING', progress: existing };

      const objectiveId =
        input.studentObjectiveId ?? (await currentObjectiveId(client, userId));
      if (!objectiveId) throw new Error('active student objective not found');
      const objective = await client.query(
        `SELECT 1
           FROM learning.student_objectives so
           JOIN learning.objective_topics ot
             ON ot.objective_id = so.objective_id AND ot.topic_id = $3
          WHERE so.id = $1 AND so.student_id = $2 AND so.active`,
        [objectiveId, userId, input.topicId],
      );
      if (objective.rowCount === 0) {
        throw new Error('topic is not part of the active student objective');
      }

      const saved =
        expectedVersion === 0
          ? await insertProgress(client, userId, progress, input)
          : await updateProgress(
              client,
              userId,
              expectedVersion,
              progress,
              input,
            );
      if (!saved) return { kind: 'CONFLICT' };

      await client.query(
        `INSERT INTO learning.session_outcomes
           (idempotency_key, student_id, student_objective_id, topic_id,
            completed_at, minutes, correct_answers, total_questions,
            guessed_answers, confidence, resulting_status, resulting_mastery,
            resulting_review_stage, resulting_next_review_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          input.idempotencyKey,
          userId,
          objectiveId,
          input.topicId,
          input.completedAt,
          input.minutes,
          input.correct,
          input.total,
          input.guessed,
          input.confidence,
          progress.status,
          progress.mastery,
          progress.reviewStage,
          progress.nextReviewAt,
        ],
      );
      // A conclusão idempotente também fecha o rascunho persistido da sessão.
      // O endpoint antigo não recebe o id da sessão, então o assunto é a chave segura.
      await client.query(
        `UPDATE learning.study_sessions
            SET status = 'COMPLETED', ended_at = COALESCE(ended_at, $3),
                last_activity_at = $3, version = version + 1, updated_at = $3
          WHERE student_id = $1 AND topic_id = $2
            AND status IN ('ACTIVE', 'PAUSED')`,
        [userId, input.topicId, input.completedAt],
      );
      return { kind: 'SAVED', progress: saved };
    });
  }

  listSessionRecords(
    userId: string,
    role: AccountRole,
    studentObjectiveId?: string,
  ): Promise<SessionRecord[]> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<{
        topic_id: string;
        discipline_id: string;
        discipline: string;
        completed_at: Date | string;
        minutes: string | number;
        correct_answers: number;
        total_questions: number;
        guessed_answers: number;
      }>(
        `SELECT o.topic_id, s.id AS discipline_id, s.name AS discipline,
                o.completed_at, o.minutes, o.correct_answers,
                o.total_questions, o.guessed_answers
           FROM learning.session_outcomes o
           JOIN catalog.topics t ON t.id = o.topic_id
           JOIN catalog.subjects s ON s.id = t.subject_id
          WHERE o.student_id = $1
            AND ($2::uuid IS NULL OR o.student_objective_id = $2)
          ORDER BY o.completed_at`,
        [userId, studentObjectiveId ?? null],
      );
      return result.rows.map((row) => ({
        topicId: row.topic_id,
        disciplineId: row.discipline_id,
        discipline: row.discipline,
        completedAt: iso(row.completed_at)!,
        minutes: Number(row.minutes),
        correct: row.correct_answers,
        total: row.total_questions,
        guessed: row.guessed_answers,
      }));
    });
  }
}

async function currentObjectiveId(
  client: RawSqlClient,
  userId: string,
): Promise<string | null> {
  const result = await client.query<{ id: string }>(
    `SELECT id FROM learning.student_objectives
      WHERE student_id = $1 AND active
      ORDER BY priority DESC, created_at
      LIMIT 1`,
    [userId],
  );
  return result.rows[0]?.id ?? (await linkPlanObjective(client, userId));
}

/**
 * Conta sem objetivo vinculado: usa o objetivo ativo do plano salvo
 * (learning.study_plans) e o programa aprovado correspondente — o do foco
 * escolhido ou, sem foco, o padrão do tipo de objetivo.
 */
async function linkPlanObjective(
  client: RawSqlClient,
  userId: string,
): Promise<string | null> {
  const objective = await client.query<{ id: string }>(
    `WITH plan AS (
       SELECT plan FROM learning.study_plans WHERE user_id = $1
     ), chosen AS (
       SELECT o
         FROM plan, jsonb_array_elements(plan.plan -> 'objectives')
              WITH ORDINALITY AS item(o, position)
        WHERE coalesce((o ->> 'configured')::boolean, false)
        ORDER BY (o ->> 'id' = plan.plan ->> 'activeObjectiveId') DESC NULLS LAST,
                 (o ->> 'goal' = plan.plan -> 'answers' ->> 'primaryGoal') DESC NULLS LAST,
                 position
        LIMIT 1
     )
     SELECT ob.id
       FROM chosen
       JOIN catalog.programs p
         ON p.active
        AND p.goal = chosen.o ->> 'goal'
        AND (p.code = upper(chosen.o ->> 'focusId')
             OR (chosen.o ->> 'focusId' IS NULL AND p.is_default))
       JOIN learning.objectives ob ON ob.program_id = p.id
      ORDER BY (p.code = upper(chosen.o ->> 'focusId')) DESC NULLS LAST
      LIMIT 1`,
    [userId],
  );
  const objectiveId = objective.rows[0]?.id;
  if (!objectiveId) return null;
  const linked = await client.query<{ id: string }>(
    `INSERT INTO learning.student_objectives (student_id, objective_id, priority)
     VALUES ($1, $2, 1)
     RETURNING id`,
    [userId, objectiveId],
  );
  return linked.rows[0]?.id ?? null;
}

async function existingOutcome(
  client: RawSqlClient,
  userId: string,
  idempotencyKey: string,
): Promise<StoredTopicProgress | null> {
  const result = await client.query<ProgressRow>(
    `SELECT p.topic_id, p.status, p.mastery, p.sessions, p.review_stage,
            p.last_studied_at, p.next_review_at, p.version
       FROM learning.session_outcomes o
       JOIN learning.topic_progress p
         ON p.student_id = o.student_id AND p.topic_id = o.topic_id
      WHERE o.student_id = $1 AND o.idempotency_key = $2`,
    [userId, idempotencyKey],
  );
  return result.rows[0] ? mapProgress(result.rows[0]) : null;
}

async function insertProgress(
  client: RawSqlClient,
  userId: string,
  progress: TopicProgress,
  input: CompleteSessionInput,
): Promise<StoredTopicProgress | null> {
  const result = await client.query<ProgressRow>(
    `INSERT INTO learning.topic_progress
       (student_id, topic_id, status, mastery, sessions, review_stage,
        last_studied_at, next_review_at, total_minutes, total_questions,
        correct_questions, guessed_questions)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     ON CONFLICT DO NOTHING
     RETURNING topic_id, status, mastery, sessions, review_stage,
               last_studied_at, next_review_at, version`,
    [
      userId,
      progress.topicId,
      progress.status,
      progress.mastery,
      progress.sessions,
      progress.reviewStage,
      progress.lastStudiedAt,
      progress.nextReviewAt,
      input.minutes,
      input.total,
      input.correct,
      input.guessed,
    ],
  );
  return result.rows[0] ? mapProgress(result.rows[0]) : null;
}

async function updateProgress(
  client: RawSqlClient,
  userId: string,
  expectedVersion: number,
  progress: TopicProgress,
  input: CompleteSessionInput,
): Promise<StoredTopicProgress | null> {
  const result = await client.query<ProgressRow>(
    `UPDATE learning.topic_progress
        SET status = $4, mastery = $5, sessions = $6, review_stage = $7,
            last_studied_at = $8, next_review_at = $9,
            total_minutes = total_minutes + $10,
            total_questions = total_questions + $11,
            correct_questions = correct_questions + $12,
            guessed_questions = guessed_questions + $13,
            version = version + 1
      WHERE student_id = $1 AND topic_id = $2 AND version = $3
      RETURNING topic_id, status, mastery, sessions, review_stage,
                last_studied_at, next_review_at, version`,
    [
      userId,
      progress.topicId,
      expectedVersion,
      progress.status,
      progress.mastery,
      progress.sessions,
      progress.reviewStage,
      progress.lastStudiedAt,
      progress.nextReviewAt,
      input.minutes,
      input.total,
      input.correct,
      input.guessed,
    ],
  );
  return result.rows[0] ? mapProgress(result.rows[0]) : null;
}

function mapProgress(row: ProgressRow): StoredTopicProgress {
  return {
    topicId: row.topic_id,
    status: row.status,
    mastery: Number(row.mastery),
    sessions: row.sessions,
    reviewStage: row.review_stage,
    lastStudiedAt: iso(row.last_studied_at),
    nextReviewAt: iso(row.next_review_at),
    version: row.version,
  };
}

function iso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}
