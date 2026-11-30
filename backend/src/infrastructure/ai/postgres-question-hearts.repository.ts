import type { AccountRole } from '../../core/ports/auth-repository.js';
import type { QuestionHeartsRepository } from '../../core/ports/question-hearts-repository.js';
import type { SubscriptionPlan } from '../../core/subscription/plan-catalog.js';
import {
  HEART_RULES,
  heartsStatus,
  refundHeart,
  spendHeart,
  type StoredHearts,
} from '../../core/subscription/question-hearts.js';
import {
  RawSqlClient,
  RlsDatabaseContext,
} from '../../platform/database/rls-database-context.js';

interface HeartsRow {
  hearts: number;
  updated_at: Date | string;
}

export class PostgresQuestionHeartsRepository implements QuestionHeartsRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  status(userId: string, role: AccountRole, plan: SubscriptionPlan, now: Date) {
    return this.database.runAsUser(userId, role, async (client) =>
      heartsStatus(plan, await this.read(client, userId, false), now),
    );
  }

  spend(userId: string, role: AccountRole, plan: SubscriptionPlan, now: Date) {
    return this.database.runAsUser(userId, role, async (client) => {
      const stored = await this.read(client, userId, true, plan);
      const result = spendHeart(plan, stored, now);
      if (result.ok) await this.write(client, userId, result.next);
      return { ok: result.ok, status: heartsStatus(plan, result.next, now) };
    });
  }

  refund(userId: string, role: AccountRole, plan: SubscriptionPlan, now: Date) {
    return this.database.runAsUser(userId, role, async (client) => {
      const stored = await this.read(client, userId, true, plan);
      const next = refundHeart(plan, stored, now);
      await this.write(client, userId, next);
      return heartsStatus(plan, next, now);
    });
  }

  /** Com `lock`, cria a linha se faltar e a trava até o fim da transação (dois pedidos não gastam o mesmo coração). */
  private async read(
    client: RawSqlClient,
    userId: string,
    lock: boolean,
    plan?: SubscriptionPlan,
  ): Promise<StoredHearts | null> {
    if (lock && plan) {
      await client.query(
        `INSERT INTO ai.question_hearts (user_id, hearts) VALUES ($1, $2)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId, HEART_RULES[plan].max],
      );
    }
    const result = await client.query<HeartsRow>(
      `SELECT hearts, updated_at FROM ai.question_hearts WHERE user_id = $1${lock ? ' FOR UPDATE' : ''}`,
      [userId],
    );
    const row = result.rows[0];
    return row
      ? { hearts: Number(row.hearts), updatedAt: new Date(row.updated_at) }
      : null;
  }

  private async write(
    client: RawSqlClient,
    userId: string,
    state: StoredHearts,
  ): Promise<void> {
    await client.query(
      `UPDATE ai.question_hearts SET hearts = $2, updated_at = $3 WHERE user_id = $1`,
      [userId, state.hearts, state.updatedAt],
    );
  }
}
