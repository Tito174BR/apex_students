import type { AccountRole } from '../../core/ports/auth-repository.js';
import type {
  StartStudySessionInput,
  StoredStudySession,
  StudySessionCheckpointInput,
  StudySessionRepository,
  StudySessionStatus,
} from '../../core/ports/study-session-repository.js';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

interface SessionRow {
  id: string;
  topic_id: string;
  student_objective_id: string;
  status: StudySessionStatus;
  started_at: Date | string;
  ended_at: Date | string | null;
  last_activity_at: Date | string;
  version: number;
  plan_snapshot: Record<string, unknown>;
  state: Record<string, unknown>;
  elapsed_seconds: number;
  correct_answers: number;
  total_questions: number;
  guessed_answers: number;
  checkpoint_sequence: number | null;
}

export class PostgresStudySessionRepository implements StudySessionRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  findActive(userId: string, role: AccountRole) {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<SessionRow>(
        sessionQuery('s.student_id = $1'),
        [userId],
      );
      return result.rows[0] ? mapSession(result.rows[0]) : null;
    });
  }

  start(
    userId: string,
    role: AccountRole,
    input: StartStudySessionInput,
  ): Promise<StoredStudySession> {
    return this.database.runAsUser(userId, role, async (client) => {
      const existing = await client.query<SessionRow>(
        sessionQuery("s.student_id = $1 AND s.status IN ('ACTIVE', 'PAUSED')"),
        [userId],
      );
      if (existing.rows[0]) return mapSession(existing.rows[0]);

      const objective = await client.query<{ id: string }>(
        `SELECT so.id
           FROM learning.student_objectives so
           JOIN learning.objective_topics ot ON ot.objective_id = so.objective_id
          WHERE so.student_id = $1 AND so.active AND ot.topic_id = $2
            AND ($3::uuid IS NULL OR so.id = $3)
          ORDER BY (so.id = $3) DESC NULLS LAST, so.priority DESC, so.created_at
          LIMIT 1`,
        [userId, input.topicId, input.studentObjectiveId ?? null],
      );
      const objectiveId = objective.rows[0]?.id;
      if (!objectiveId)
        throw new Error('topic is not part of an active study objective');

      const result = await client.query<SessionRow>(
        `INSERT INTO learning.study_sessions
           (student_id, student_objective_id, topic_id, status, plan_snapshot,
            state, elapsed_seconds, correct_answers, total_questions, guessed_answers)
         VALUES ($1, $2, $3, 'ACTIVE', $4::jsonb, $5::jsonb, $6, $7, $8, $9)
         RETURNING ${sessionColumns('')}, NULL::integer AS checkpoint_sequence`,
        [
          userId,
          objectiveId,
          input.topicId,
          JSON.stringify(input.planSnapshot),
          JSON.stringify(input.state),
          input.elapsedSeconds,
          input.correctAnswers,
          input.totalQuestions,
          input.guessedAnswers,
        ],
      );
      return mapSession(result.rows[0]!);
    });
  }

  checkpoint(
    userId: string,
    role: AccountRole,
    input: StudySessionCheckpointInput,
  ): Promise<StoredStudySession | null> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<SessionRow>(
        `UPDATE learning.study_sessions
            SET state = $4::jsonb,
                elapsed_seconds = $5,
                correct_answers = $6,
                total_questions = $7,
                guessed_answers = $8,
                version = version + 1,
                last_activity_at = now(),
                updated_at = now()
          WHERE id = $1 AND student_id = $2
            AND status IN ('ACTIVE', 'PAUSED') AND version = $3
          RETURNING ${sessionColumns('')}, version AS checkpoint_sequence`,
        [
          input.sessionId,
          userId,
          input.expectedVersion,
          JSON.stringify(input.state),
          input.elapsedSeconds,
          input.correctAnswers,
          input.totalQuestions,
          input.guessedAnswers,
        ],
      );
      const row = result.rows[0];
      if (!row) return null;
      await client.query(
        `INSERT INTO learning.session_checkpoints (session_id, sequence, state)
         VALUES ($1, $2, $3::jsonb)`,
        [input.sessionId, row.version, JSON.stringify(input.state)],
      );
      return mapSession(row);
    });
  }

  transition(
    userId: string,
    role: AccountRole,
    sessionId: string,
    from: StudySessionStatus,
    to: StudySessionStatus,
    expectedVersion: number,
  ): Promise<StoredStudySession | null> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<SessionRow>(
        `UPDATE learning.study_sessions
            SET status = $4,
                ended_at = CASE WHEN $4 IN ('COMPLETED', 'ABANDONED', 'ARCHIVED')
                                THEN now() ELSE NULL END,
                version = version + 1,
                last_activity_at = now(),
                updated_at = now()
          WHERE id = $1 AND student_id = $2 AND status = $3 AND version = $5
          RETURNING ${sessionColumns('')}, NULL::integer AS checkpoint_sequence`,
        [sessionId, userId, from, to, expectedVersion],
      );
      return result.rows[0] ? mapSession(result.rows[0]) : null;
    });
  }
}

function sessionColumns(alias: string): string {
  const prefix = alias ? `${alias}.` : '';
  return `${prefix}id, ${prefix}topic_id, ${prefix}student_objective_id,
    ${prefix}status, ${prefix}started_at, ${prefix}ended_at,
    ${prefix}last_activity_at, ${prefix}version, ${prefix}plan_snapshot,
    ${prefix}state, ${prefix}elapsed_seconds, ${prefix}correct_answers,
    ${prefix}total_questions, ${prefix}guessed_answers`;
}

function sessionQuery(condition: string): string {
  return `SELECT ${sessionColumns('s')}, cp.sequence AS checkpoint_sequence
            FROM learning.study_sessions s
            LEFT JOIN LATERAL (
              SELECT sequence FROM learning.session_checkpoints
               WHERE session_id = s.id ORDER BY sequence DESC LIMIT 1
            ) cp ON true
           WHERE ${condition}
             AND s.status IN ('ACTIVE', 'PAUSED')
           ORDER BY s.last_activity_at DESC
           LIMIT 1`;
}

function mapSession(row: SessionRow): StoredStudySession {
  return {
    id: row.id,
    topicId: row.topic_id,
    studentObjectiveId: row.student_objective_id,
    status: row.status,
    startedAt: iso(row.started_at),
    endedAt: row.ended_at ? iso(row.ended_at) : null,
    lastActivityAt: iso(row.last_activity_at),
    version: row.version,
    planSnapshot: row.plan_snapshot,
    state: row.state,
    elapsedSeconds: row.elapsed_seconds,
    correctAnswers: row.correct_answers,
    totalQuestions: row.total_questions,
    guessedAnswers: row.guessed_answers,
    checkpointSequence: row.checkpoint_sequence,
  };
}

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}
