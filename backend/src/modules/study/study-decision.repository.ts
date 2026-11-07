import type { Pool, PoolClient } from 'pg';
import type {
  StudyDecision,
  StudySignals,
} from '../../core/study/study-decision.js';

export class StudyDecisionRepository {
  constructor(private readonly pool: Pool | null) {}

  get available(): boolean {
    return this.pool !== null;
  }

  async record(
    studentId: string,
    sessionId: string,
    signals: StudySignals,
    decision: StudyDecision,
  ): Promise<{ id: string; decision: StudyDecision }> {
    return this.withServiceContext(async (client) => {
      const session = await client.query<{ id: string }>(
        `SELECT id FROM learning.study_sessions
         WHERE id = $1 AND student_id = $2`,
        [sessionId, studentId],
      );
      if (!session.rows[0]) throw new Error('session not found');

      const result = await client.query<{ id: string }>(
        `INSERT INTO cognition.decisions
          (student_id, session_id, decision_type, decision, reason, policy,
           confidence, evidence)
         VALUES ($1, $2, 'NEXT_ACTIVITY', $3::jsonb, $4, $5, $6, $7::jsonb)
         RETURNING id`,
        [
          studentId,
          sessionId,
          JSON.stringify(decision),
          decision.reason,
          decision.policy,
          decision.confidence,
          JSON.stringify([signals]),
        ],
      );
      return { id: result.rows[0].id, decision };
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
