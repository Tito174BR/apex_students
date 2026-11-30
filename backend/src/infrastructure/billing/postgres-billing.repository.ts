import type {
  BillingAccount,
  BillingEventTarget,
  BillingRepository,
  PaymentReminderCandidate,
  StoredSubscription,
  SubscriptionStateUpdate,
} from '../../core/ports/billing-repository.js';
import type { AccountRole } from '../../core/ports/auth-repository.js';
import {
  BillingRuleError,
  type PaidPlan,
  type PaymentMethod,
} from '../../core/subscription/billing.js';
import {
  PAYMENT_REMINDER_MAX,
  PAYMENT_REMINDER_STATUSES,
} from '../../core/subscription/payment-reminder.js';
import type { SubscriptionPlan } from '../../core/subscription/plan-catalog.js';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

type Row = {
  id: string;
  plan: PaidPlan;
  method: PaymentMethod;
  idempotency_key: string;
  provider_subscription_id: string | null;
  status: string;
  paid_until: string | Date | null;
  checkout_url: string | null;
  provider_checked_at: string | Date | null;
  created_at: string | Date;
};

const COLUMNS = `id, plan, method, idempotency_key, provider_subscription_id,
  status, paid_until::text AS paid_until, checkout_url, provider_checked_at,
  created_at`;

const toStored = (row: Row): StoredSubscription => ({
  id: row.id,
  plan: row.plan,
  method: row.method,
  idempotencyKey: row.idempotency_key,
  providerSubscriptionId: row.provider_subscription_id,
  status: row.status,
  paidUntil:
    row.paid_until === null ? null : String(row.paid_until).slice(0, 10),
  checkoutUrl: row.checkout_url,
  providerCheckedAt:
    row.provider_checked_at === null
      ? null
      : row.provider_checked_at instanceof Date
        ? row.provider_checked_at.toISOString()
        : String(row.provider_checked_at),
  createdAt:
    row.created_at instanceof Date
      ? row.created_at.toISOString()
      : String(row.created_at),
});

export class PostgresBillingRepository implements BillingRepository {
  constructor(private readonly db: RlsDatabaseContext) {}

  listSubscriptions(account: BillingAccount): Promise<StoredSubscription[]> {
    return this.db.runAsUser(account.id, account.role, async (client) => {
      const result = await client.query<Row>(
        `SELECT ${COLUMNS} FROM billing.subscriptions
          WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
        [account.id],
      );
      return result.rows.map(toStored);
    });
  }

  async createSubscription(
    account: BillingAccount,
    input: { plan: PaidPlan; method: PaymentMethod; idempotencyKey: string },
  ): Promise<StoredSubscription> {
    try {
      return await this.db.runAsUser(
        account.id,
        account.role,
        async (client) => {
          const result = await client.query<Row>(
            `INSERT INTO billing.subscriptions (user_id, plan, method, idempotency_key)
           VALUES ($1, $2, $3, $4) RETURNING ${COLUMNS}`,
            [account.id, input.plan, input.method, input.idempotencyKey],
          );
          return toStored(result.rows[0]!);
        },
      );
    } catch (error) {
      // Corrida com outro pedido simultâneo da mesma conta.
      if (isUniqueViolation(error)) {
        throw new BillingRuleError(
          'SUBSCRIPTION_OPEN',
          'Há uma assinatura em andamento. Atualize a página para continuar.',
        );
      }
      throw error;
    }
  }

  saveSync(
    account: BillingAccount,
    updates: readonly SubscriptionStateUpdate[],
    plan: SubscriptionPlan,
  ): Promise<void> {
    return this.db.runAsUser(account.id, account.role, async (client) => {
      let stale = false;
      for (const update of updates) {
        const result = await client.query(
          `UPDATE billing.subscriptions
              SET provider_subscription_id = $3, status = $4,
                  paid_until = $5::date, checkout_url = $6,
                  provider_checked_at = now(),
                  -- Saiu da cobrança pendente: a próxima pendência recomeça os avisos.
                  payment_reminder_at = CASE WHEN $4 = ANY($7::text[]) THEN payment_reminder_at END,
                  payment_reminders = CASE WHEN $4 = ANY($7::text[]) THEN payment_reminders ELSE 0 END
            WHERE id = $1 AND user_id = $2
              AND status = $8 AND paid_until IS NOT DISTINCT FROM $9::date`,
          [
            update.id,
            account.id,
            update.providerSubscriptionId,
            update.status,
            update.paidUntil,
            update.checkoutUrl,
            PAYMENT_REMINDER_STATUSES,
            update.expected.status,
            update.expected.paidUntil,
          ],
        );
        if (result.rowCount === 0) stale = true;
      }
      // Outra escrita (ex.: estorno pelo webhook) chegou antes: o plano calculado aqui é velho.
      if (stale) return;
      await client.query(
        `UPDATE identity.users SET plan = $2, updated_at = now()
          WHERE id = $1 AND plan IS DISTINCT FROM $2`,
        [account.id, plan],
      );
    });
  }

  markFailed(account: BillingAccount, id: string): Promise<void> {
    return this.db.runAsUser(account.id, account.role, async (client) => {
      await client.query(
        `UPDATE billing.subscriptions SET status = 'FAILED'
          WHERE id = $1 AND user_id = $2 AND provider_subscription_id IS NULL`,
        [id, account.id],
      );
    });
  }

  rememberDeletedSubscriptions(account: BillingAccount): Promise<void> {
    return this.db.runAsService(async (client) => {
      await client.query(
        `INSERT INTO billing.deleted_subscriptions (provider_subscription_id)
         SELECT provider_subscription_id FROM billing.subscriptions
          WHERE user_id = $1 AND provider_subscription_id IS NOT NULL
         ON CONFLICT DO NOTHING`,
        [account.id],
      );
    });
  }

  isDeletedSubscription(providerSubscriptionId: string): Promise<boolean> {
    return this.db.runAsService(async (client) => {
      const result = await client.query(
        'SELECT 1 FROM billing.deleted_subscriptions WHERE provider_subscription_id = $1',
        [providerSubscriptionId],
      );
      return result.rowCount === 1;
    });
  }

  findGatewayEventTarget(
    providerSubscriptionId: string,
  ): Promise<BillingEventTarget | null> {
    return this.db.runAsService(async (client) => {
      const result = await client.query<{
        local_subscription_id: string;
        user_id: string;
        role: AccountRole;
        plan: SubscriptionPlan;
      }>(
        `SELECT s.id AS local_subscription_id,u.id AS user_id,u.role,u.plan
           FROM billing.subscriptions s
           JOIN identity.users u ON u.id=s.user_id AND u.deleted_at IS NULL
          WHERE s.provider_subscription_id=$1
          LIMIT 1`,
        [providerSubscriptionId],
      );
      const row = result.rows[0];
      return row
        ? {
            localSubscriptionId: row.local_subscription_id,
            account: { id: row.user_id, role: row.role, plan: row.plan },
          }
        : null;
    });
  }

  gatewayEventProcessed(eventId: string): Promise<boolean> {
    return this.db.runAsService(async (client) => {
      const result = await client.query<{ exists: boolean }>(
        `SELECT EXISTS(
           SELECT 1 FROM billing.gateway_events WHERE id=$1
         ) AS exists`,
        [eventId],
      );
      return result.rows[0]?.exists === true;
    });
  }

  recordGatewayEvent(
    eventId: string,
    localSubscriptionId: string,
  ): Promise<boolean> {
    return this.db.runAsService(async (client) => {
      const result = await client.query<{ id: string }>(
        `INSERT INTO billing.gateway_events(id,subscription_id)
         VALUES($1,$2) ON CONFLICT(id) DO NOTHING RETURNING id`,
        [eventId, localSubscriptionId],
      );
      return result.rowCount === 1;
    });
  }

  listPaymentReminderCandidates(
    limit: number,
  ): Promise<PaymentReminderCandidate[]> {
    return this.db.runAsService(async (client) => {
      const result = await client.query<{
        id: string;
        user_id: string;
        role: AccountRole;
        account_plan: SubscriptionPlan;
        email: string;
        name: string;
        plan: PaidPlan;
        method: PaymentMethod;
        status: string;
        created_at: Date;
        paid_until: string | null;
        payment_reminder_at: Date | null;
        payment_reminders: number;
      }>(
        // shortcut: lote ordenado pela espera mais antiga; com milhares de pendentes, filtrar o prazo no SQL.
        `SELECT s.id, u.id AS user_id, u.role, u.plan AS account_plan, u.email,
                COALESCE(p.display_name, '') AS name, s.plan, s.method, s.status,
                s.created_at, s.paid_until::text AS paid_until,
                s.payment_reminder_at, s.payment_reminders
           FROM billing.subscriptions s
           JOIN identity.users u
             ON u.id = s.user_id AND u.deleted_at IS NULL AND u.status = 'ACTIVE'
           LEFT JOIN identity.student_profiles p ON p.user_id = u.id
          WHERE s.status = ANY($1::text[])
            AND s.provider_subscription_id IS NOT NULL
            AND s.payment_reminders < $2
          ORDER BY COALESCE(s.payment_reminder_at, s.created_at)
          LIMIT $3`,
        [PAYMENT_REMINDER_STATUSES, PAYMENT_REMINDER_MAX, limit],
      );
      return result.rows.map((row) => ({
        subscriptionId: row.id,
        account: { id: row.user_id, role: row.role, plan: row.account_plan },
        email: row.email,
        name: row.name,
        plan: row.plan,
        method: row.method,
        status: row.status,
        createdAt: new Date(row.created_at).toISOString(),
        paidUntil: row.paid_until,
        lastReminderAt: row.payment_reminder_at
          ? new Date(row.payment_reminder_at).toISOString()
          : null,
        remindersSent: row.payment_reminders,
      }));
    });
  }

  claimPaymentReminder(
    id: string,
    previousReminderAt: string | null,
  ): Promise<boolean> {
    return this.db.runAsService(async (client) => {
      // Milissegundos: o valor volta ao JS como Date e precisa casar na próxima comparação.
      const result = await client.query(
        `UPDATE billing.subscriptions
            SET payment_reminder_at = date_trunc('milliseconds', now()),
                payment_reminders = payment_reminders + 1
          WHERE id = $1
            AND payment_reminder_at IS NOT DISTINCT FROM $2::timestamptz
            AND status = ANY($3::text[])
            AND payment_reminders < $4`,
        [
          id,
          previousReminderAt,
          PAYMENT_REMINDER_STATUSES,
          PAYMENT_REMINDER_MAX,
        ],
      );
      return result.rowCount === 1;
    });
  }

  releasePaymentReminder(
    id: string,
    previousReminderAt: string | null,
  ): Promise<void> {
    return this.db.runAsService(async (client) => {
      await client.query(
        `UPDATE billing.subscriptions
            SET payment_reminder_at = $2::timestamptz,
                payment_reminders = payment_reminders - 1
          WHERE id = $1 AND payment_reminders > 0`,
        [id, previousReminderAt],
      );
    });
  }
}

function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const record = error as Record<string, unknown>;
  if (record.code === '23505') return true;
  return ['original', 'parent'].some((key) => {
    const cause = record[key] as Record<string, unknown> | undefined;
    return cause?.code === '23505';
  });
}
