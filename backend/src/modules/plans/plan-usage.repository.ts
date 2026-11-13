import type { Pool, PoolClient } from 'pg';

export class PlanQuotaExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlanQuotaExceededError';
  }
}

export interface PlanUsage {
  planCode: 'FREE' | 'PRO' | 'APEX';
  dailyQuestions: number;
  monthlyAiTokens: number;
  questionsToday: number;
  tokensThisMonth: number;
}

export class PlanUsageRepository {
  constructor(private readonly pool: Pool | null) {}

  get available(): boolean {
    return this.pool !== null;
  }

  async reserveTutorQuota(
    userId: string,
    requestKey: string,
    estimatedTokens: number,
  ): Promise<string> {
    if (!Number.isInteger(estimatedTokens) || estimatedTokens < 1) {
      throw new Error('estimated tokens must be a positive integer');
    }
    return this.withServiceContext(async (client) => {
      const existing = await client.query<{ id: string; status: string }>(
        `SELECT id, status FROM ai.usage_reservations
         WHERE request_key = $1`,
        [requestKey],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].status === 'RELEASED') {
          throw new Error('usage reservation was released');
        }
        return existing.rows[0].id;
      }

      const plan = await client.query<PlanLimitRow>(
        `SELECT p.daily_questions, p.monthly_ai_tokens
         FROM identity.users u
         JOIN billing.plans p ON p.code = u.plan_code
         WHERE u.id = $1 AND u.deleted_at IS NULL
         FOR UPDATE OF u`,
        [userId],
      );
      const limits = plan.rows[0];
      if (!limits) throw new Error('plan not found');

      const reservation = await client.query<{ id: string }>(
        `INSERT INTO ai.usage_reservations
          (request_key, student_id, estimated_tokens)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [requestKey, userId, estimatedTokens],
      );
      const usage = await this.readUsage(client, userId);
      if (!usage) throw new Error('plan not found');
      if (usage.questionsToday > limits.daily_questions) {
        throw new PlanQuotaExceededError('daily tutor question limit reached');
      }
      if (usage.tokensThisMonth > limits.monthly_ai_tokens) {
        throw new PlanQuotaExceededError('monthly tutor token limit reached');
      }
      return reservation.rows[0].id;
    });
  }

  async settleTutorUsage(
    reservationId: string,
    userId: string,
    usage: {
      provider: string;
      model: string;
      promptTokens: number;
      completionTokens: number;
      latencyMs: number;
      success: boolean;
    },
  ): Promise<void> {
    await this.withServiceContext(async (client) => {
      const reservation = await client.query<{ status: string }>(
        `SELECT status FROM ai.usage_reservations
         WHERE id = $1 AND student_id = $2
         FOR UPDATE`,
        [reservationId, userId],
      );
      const current = reservation.rows[0];
      if (!current) throw new Error('usage reservation not found');
      if (current.status === 'SETTLED') return;
      if (current.status !== 'RESERVED')
        throw new Error('usage reservation is not active');
      await client.query(
        `INSERT INTO ai.usage_events
          (student_id, provider, model, operation, prompt_tokens,
           completion_tokens, latency_ms, success, reservation_id)
         VALUES ($1, $2, $3, 'TUTOR_CHAT', $4, $5, $6, $7, $8)
         ON CONFLICT (reservation_id) WHERE reservation_id IS NOT NULL DO NOTHING`,
        [
          userId,
          usage.provider,
          usage.model,
          usage.promptTokens,
          usage.completionTokens,
          usage.latencyMs,
          usage.success,
          reservationId,
        ],
      );
      await client.query(
        `UPDATE ai.usage_reservations
         SET status = 'SETTLED', prompt_tokens = $2,
             completion_tokens = $3, settled_at = now()
         WHERE id = $1`,
        [reservationId, usage.promptTokens, usage.completionTokens],
      );
    });
  }

  async releaseTutorReservation(
    reservationId: string,
    userId: string,
  ): Promise<void> {
    await this.withServiceContext(async (client) => {
      await client.query(
        `UPDATE ai.usage_reservations
         SET status = 'RELEASED', settled_at = now()
         WHERE id = $1 AND student_id = $2 AND status = 'RESERVED'`,
        [reservationId, userId],
      );
    });
  }

  async releaseOrphanedReservations(): Promise<void> {
    await this.withServiceContext(async (client) => {
      await client.query(
        `UPDATE ai.usage_reservations r
         SET status = 'RELEASED', settled_at = now()
         WHERE r.status = 'RESERVED'
           AND r.created_at < now() - interval '15 minutes'
           AND NOT EXISTS (
             SELECT 1 FROM platform.outbox_jobs j
             WHERE j.job_type = 'AI_USAGE_SETTLE'
               AND j.payload->>'reservationId' = r.id::text
               AND j.status IN ('PENDING', 'PROCESSING')
           )`,
      );
    });
  }

  async findForUser(userId: string): Promise<PlanUsage | null> {
    return this.withServiceContext(async (client) =>
      this.readUsage(client, userId),
    );
  }

  private async readUsage(
    client: PoolClient,
    userId: string,
  ): Promise<PlanUsage | null> {
    const result = await client.query<PlanUsageRow>(
      `SELECT u.plan_code, p.daily_questions, p.monthly_ai_tokens,
              (SELECT COUNT(*) FROM ai.usage_events e
               WHERE e.student_id = u.id AND e.operation = 'TUTOR_CHAT'
                 AND e.success AND e.created_at >= date_trunc('day', now()))
              + (SELECT COUNT(*) FROM ai.usage_reservations r
                 WHERE r.student_id = u.id AND r.status = 'RESERVED')
              AS questions_today,
              (SELECT COALESCE(SUM(e.prompt_tokens + e.completion_tokens), 0)
               FROM ai.usage_events e
               WHERE e.student_id = u.id AND e.success
                 AND e.created_at >= date_trunc('month', now()))
              + (SELECT COALESCE(SUM(r.estimated_tokens), 0)
                 FROM ai.usage_reservations r
                 WHERE r.student_id = u.id AND r.status = 'RESERVED')
              AS tokens_this_month
       FROM identity.users u
       JOIN billing.plans p ON p.code = u.plan_code
       WHERE u.id = $1 AND u.deleted_at IS NULL`,
      [userId],
    );
    const row = result.rows[0];
    return row
      ? {
          planCode: row.plan_code,
          dailyQuestions: row.daily_questions,
          monthlyAiTokens: row.monthly_ai_tokens,
          questionsToday: Number(row.questions_today),
          tokensThisMonth: Number(row.tokens_this_month),
        }
      : null;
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

interface PlanUsageRow {
  plan_code: PlanUsage['planCode'];
  daily_questions: number;
  monthly_ai_tokens: number;
  questions_today: number | string;
  tokens_this_month: number | string;
}

interface PlanLimitRow {
  daily_questions: number;
  monthly_ai_tokens: number;
}
