import type { Pool, PoolClient } from 'pg';
import {
  validateSessionTransition,
  type SessionStatus,
} from '../../core/session/session-state.js';

export interface StudySession {
  id: string;
  objectiveId: string;
  status: SessionStatus;
  startedAt: string;
  endedAt: string | null;
  lastActivityAt: string;
  version: number;
}

export interface SessionCheckpoint {
  id: string;
  sequence: number;
  state: Record<string, unknown>;
  createdAt: string;
}

export class SessionRepository {
  constructor(private readonly pool: Pool | null) {}

  get available(): boolean {
    return this.pool !== null;
  }

  async start(studentId: string, objectiveId: string): Promise<StudySession> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<SessionRow>(
        `INSERT INTO learning.study_sessions (student_id, student_objective_id)
         SELECT student_id, id
         FROM learning.student_objectives
         WHERE id = $1 AND student_id = $2 AND active
         RETURNING id, student_objective_id, status, started_at, ended_at,
                   last_activity_at, version`,
        [objectiveId, studentId],
      );
      if (!result.rows[0]) throw new Error('objective not found');
      return toSession(result.rows[0]);
    });
  }

  async findActive(studentId: string): Promise<StudySession | null> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<SessionRow>(
        `SELECT id, student_objective_id, status, started_at, ended_at,
                last_activity_at, version
         FROM learning.study_sessions
         WHERE student_id = $1 AND status = 'ACTIVE'
         ORDER BY last_activity_at DESC
         LIMIT 1`,
        [studentId],
      );
      return result.rows[0] ? toSession(result.rows[0]) : null;
    });
  }

  async checkpoint(
    studentId: string,
    sessionId: string,
    state: Record<string, unknown>,
  ): Promise<SessionCheckpoint> {
    return this.withServiceContext(async (client) => {
      const session = await client.query<{ id: string }>(
        `SELECT id FROM learning.study_sessions
         WHERE id = $1 AND student_id = $2 AND status IN ('ACTIVE', 'PAUSED')
         FOR UPDATE`,
        [sessionId, studentId],
      );
      if (!session.rows[0]) throw new Error('session not found');

      const result = await client.query<CheckpointRow>(
        `INSERT INTO learning.session_checkpoints (session_id, sequence, state)
         SELECT $1, COALESCE(MAX(sequence), 0) + 1, $2::jsonb
         FROM learning.session_checkpoints
         WHERE session_id = $1
         RETURNING id, sequence, state, created_at`,
        [sessionId, JSON.stringify(state)],
      );
      await client.query(
        `UPDATE learning.study_sessions
         SET last_activity_at = now(), version = version + 1, updated_at = now()
         WHERE id = $1`,
        [sessionId],
      );
      return toCheckpoint(result.rows[0]);
    });
  }

  async transition(
    studentId: string,
    sessionId: string,
    to: SessionStatus,
  ): Promise<StudySession | null> {
    return this.withServiceContext(async (client) => {
      const current = await client.query<SessionRow>(
        `SELECT id, student_objective_id, status, started_at, ended_at,
                last_activity_at, version
         FROM learning.study_sessions
         WHERE id = $1 AND student_id = $2
         FOR UPDATE`,
        [sessionId, studentId],
      );
      const session = current.rows[0];
      if (!session) return null;
      if (!validateSessionTransition(session.status, to).allowed) {
        throw new Error(
          `invalid session transition: ${session.status} -> ${to}`,
        );
      }

      const result = await client.query<SessionRow>(
        `UPDATE learning.study_sessions
         SET status = $2,
             ended_at = CASE WHEN $2 IN ('COMPLETED', 'ABANDONED', 'ARCHIVED')
                             THEN now() ELSE NULL END,
             last_activity_at = now(), version = version + 1, updated_at = now()
         WHERE id = $1
         RETURNING id, student_objective_id, status, started_at, ended_at,
                   last_activity_at, version`,
        [sessionId, to],
      );
      return toSession(result.rows[0]);
    });
  }

  private async withServiceContext<T>(
    operation: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    if (!this.pool) throw new Error('database is not configured');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('app.current_role', 'SERVICE', true)",
      );
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

interface SessionRow {
  id: string;
  student_objective_id: string;
  status: SessionStatus;
  started_at: string;
  ended_at: string | null;
  last_activity_at: string;
  version: number;
}

interface CheckpointRow {
  id: string;
  sequence: number;
  state: Record<string, unknown>;
  created_at: string;
}

function toSession(row: SessionRow): StudySession {
  return {
    id: row.id,
    objectiveId: row.student_objective_id,
    status: row.status,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    lastActivityAt: row.last_activity_at,
    version: row.version,
  };
}

function toCheckpoint(row: CheckpointRow): SessionCheckpoint {
  return {
    id: row.id,
    sequence: row.sequence,
    state: row.state,
    createdAt: row.created_at,
  };
}
