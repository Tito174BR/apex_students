import type { AccountRole } from '../../core/ports/auth-repository.js';
import type {
  AiUsageEvent,
  AiUsageRepository,
} from '../../core/ports/ai-usage-repository.js';
import type { AiUsageCounters } from '../../core/subscription/ai-usage-quota.js';
import {
  RlsDatabaseContext,
  type RawSqlClient,
} from '../../platform/database/rls-database-context.js';

interface CountersRow {
  tokens: string | number | null;
  questions: string | number | null;
  assists: string | number | null;
}

/** Meses e dias seguem a data civil de São Paulo, como o `paidUntil` da assinatura. */
const MONTH_START = `date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'`;
const DAY_START = `date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'`;

export class PostgresAiUsageRepository implements AiUsageRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  counters(userId: string, role: AccountRole): Promise<AiUsageCounters> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<CountersRow>(
        `SELECT COALESCE(SUM(COALESCE(billed_tokens, prompt_tokens + completion_tokens)), 0) AS tokens,
                COUNT(*) FILTER (WHERE operation = 'tutor.chat' AND created_at >= ${DAY_START}) AS questions,
                COUNT(*) FILTER (WHERE operation = 'learning.assist' AND created_at >= ${DAY_START}) AS assists
           FROM ai.usage_events
          WHERE student_id = $1
            AND success
            AND created_at >= ${MONTH_START}`,
        [userId],
      );
      return countersOf(result.rows[0]);
    });
  }

  reserve(
    userId: string,
    operation: AiUsageEvent['operation'],
    allowed: (counters: AiUsageCounters) => boolean,
  ): Promise<{ id: number | null; counters: AiUsageCounters }> {
    return this.database.runAsService(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `ai-quota:${userId}`,
      ]);
      await client.query(
        `UPDATE ai.usage_events
            SET success = false, error_code = 'RESERVATION_EXPIRED'
          WHERE student_id = $1 AND error_code = 'RESERVATION_PENDING'
            AND created_at < now() - interval '10 minutes'`,
        [userId],
      );
      const counters = await this.countersWithClient(client, userId);
      if (!allowed(counters)) return { id: null, counters };
      const result = await client.query<{ id: number }>(
        `INSERT INTO ai.usage_events
           (student_id, provider, model, operation, prompt_tokens,
            completion_tokens, latency_ms, success, error_code)
         VALUES ($1, 'quota-reservation', 'pending', $2, 0, 0, 0, true,
                 'RESERVATION_PENDING')
         RETURNING id`,
        [userId, operation],
      );
      return { id: result.rows[0]!.id, counters };
    });
  }

  finalize(
    userId: string,
    reservationId: number,
    event: AiUsageEvent,
  ): Promise<void> {
    return this.database.runAsService(async (client) => {
      const result = await client.query(
        `UPDATE ai.usage_events
            SET conversation_id = $3, provider = $4, model = $5,
                operation = $6, prompt_tokens = $7, completion_tokens = $8,
                latency_ms = $9, billed_tokens = $10,
                estimated_cost_usd = $11, success = true,
                error_code = NULL
          WHERE id = $1 AND student_id = $2
            AND error_code = 'RESERVATION_PENDING'`,
        [
          reservationId,
          userId,
          event.conversationId ?? null,
          event.provider,
          event.model,
          event.operation,
          clampInt(event.promptTokens),
          clampInt(event.completionTokens),
          clampInt(event.latencyMs),
          billed(event),
          event.estimatedCostUsd ?? null,
        ],
      );
      if (result.rowCount !== 1) throw new Error('AI reservation not found');
    });
  }

  release(
    userId: string,
    reservationId: number,
    errorCode: string,
  ): Promise<void> {
    return this.database.runAsService(async (client) => {
      await client.query(
        `UPDATE ai.usage_events
            SET success = false, error_code = $3
          WHERE id = $1 AND student_id = $2
            AND error_code = 'RESERVATION_PENDING'`,
        [reservationId, userId, errorCode.slice(0, 100)],
      );
    });
  }

  record(userId: string, event: AiUsageEvent): Promise<void> {
    return this.database.runAsService(async (client) => {
      await client.query(
        `INSERT INTO ai.usage_events
           (student_id, conversation_id, provider, model, operation,
            prompt_tokens, completion_tokens, latency_ms, billed_tokens,
            estimated_cost_usd, success)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true)`,
        [
          userId,
          event.conversationId ?? null,
          event.provider,
          event.model,
          event.operation,
          clampInt(event.promptTokens),
          clampInt(event.completionTokens),
          clampInt(event.latencyMs),
          billed(event),
          event.estimatedCostUsd ?? null,
        ],
      );
    });
  }

  private async countersWithClient(
    client: RawSqlClient,
    userId: string,
  ): Promise<AiUsageCounters> {
    const result = await client.query<CountersRow>(
      `SELECT COALESCE(SUM(COALESCE(billed_tokens, prompt_tokens + completion_tokens)), 0) AS tokens,
              COUNT(*) FILTER (WHERE operation = 'tutor.chat' AND created_at >= ${DAY_START}) AS questions,
              COUNT(*) FILTER (WHERE operation = 'learning.assist' AND created_at >= ${DAY_START}) AS assists
         FROM ai.usage_events
        WHERE student_id = $1 AND success AND created_at >= ${MONTH_START}`,
      [userId],
    );
    return countersOf(result.rows[0]);
  }
}

function countersOf(row: CountersRow | undefined): AiUsageCounters {
  return {
    tokensThisMonth: Number(row?.tokens ?? 0),
    questionsToday: Number(row?.questions ?? 0),
    assistToday: Number(row?.assists ?? 0),
  };
}

function billed(event: AiUsageEvent): number {
  return event.billedTokens === undefined
    ? clampInt(event.promptTokens) + clampInt(event.completionTokens)
    : clampInt(event.billedTokens);
}

function clampInt(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}
