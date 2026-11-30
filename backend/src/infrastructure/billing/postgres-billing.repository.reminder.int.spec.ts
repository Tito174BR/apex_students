import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PAYMENT_REMINDER_MAX } from '../../core/subscription/payment-reminder.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresBillingRepository } from './postgres-billing.repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  'PostgresBillingRepository lembrete de cobrança (PostgreSQL real, BR-SUBSCRIPTION-010)',
  () => {
    let sequelize: Sequelize;
    let repository: PostgresBillingRepository;
    const userId = randomUUID();
    const otherId = randomUUID();
    const subscriptionId = randomUUID();
    const otherSubscriptionId = randomUUID();
    const account = { id: userId, role: 'STUDENT' as const };

    const mine = async () =>
      (await repository.listPaymentReminderCandidates(10_000)).find(
        (c) => c.subscriptionId === subscriptionId,
      );

    beforeAll(async () => {
      sequelize = new Sequelize(databaseUrl!, {
        dialect: 'postgres',
        logging: false,
      });
      repository = new PostgresBillingRepository(
        new RlsDatabaseContext(sequelize),
      );
      await sequelize.query(
        `INSERT INTO identity.users(id,email,role,status)
         VALUES($1,$2,'STUDENT','ACTIVE'),($3,$4,'STUDENT','ACTIVE')`,
        {
          bind: [
            userId,
            `reminder-${userId}@example.test`,
            otherId,
            `reminder-${otherId}@example.test`,
          ],
        },
      );
      await sequelize.query(
        `INSERT INTO identity.student_profiles(user_id,display_name) VALUES($1,'Ana Teste')`,
        { bind: [userId] },
      );
      await sequelize.query(
        `INSERT INTO billing.subscriptions
           (id,user_id,plan,method,idempotency_key,provider_subscription_id,status)
         VALUES($1,$2,'pro','PIX',$3,$4,'AWAITING_PAYMENT'),
               ($5,$6,'apex','PIX',$7,$8,'ACTIVE')`,
        {
          bind: [
            subscriptionId,
            userId,
            `reminder-${randomUUID()}`,
            randomUUID(),
            otherSubscriptionId,
            otherId,
            `reminder-${randomUUID()}`,
            randomUUID(),
          ],
        },
      );
    });

    afterAll(async () => {
      await sequelize.query('DELETE FROM identity.users WHERE id = ANY($1)', {
        bind: [[userId, otherId]],
      });
      await sequelize.close();
    });

    it('lista só a cobrança pendente, com o contato do dono', async () => {
      const all = await repository.listPaymentReminderCandidates(10_000);
      expect(all.some((c) => c.subscriptionId === otherSubscriptionId)).toBe(
        false,
      );
      expect(await mine()).toMatchObject({
        account: { id: userId, role: 'STUDENT', plan: 'free' },
        email: `reminder-${userId}@example.test`,
        name: 'Ana Teste',
        plan: 'pro',
        method: 'PIX',
        status: 'AWAITING_PAYMENT',
        lastReminderAt: null,
        remindersSent: 0,
      });
    });

    it('reserva uma vez por leitura: a segunda rodada concorrente perde', async () => {
      await expect(
        repository.claimPaymentReminder(subscriptionId, null),
      ).resolves.toBe(true);
      await expect(
        repository.claimPaymentReminder(subscriptionId, null),
      ).resolves.toBe(false);
      const after = await mine();
      expect(after?.remindersSent).toBe(1);
      // O valor lido de volta casa na próxima reserva (precisão de milissegundos).
      await expect(
        repository.claimPaymentReminder(subscriptionId, after!.lastReminderAt),
      ).resolves.toBe(true);
      await repository.releasePaymentReminder(
        subscriptionId,
        after!.lastReminderAt,
      );
      expect(await mine()).toMatchObject({
        remindersSent: 1,
        lastReminderAt: after!.lastReminderAt,
      });
    });

    it('para no limite e zera quando a assinatura sai da pendência', async () => {
      await sequelize.query(
        'UPDATE billing.subscriptions SET payment_reminders=$2 WHERE id=$1',
        { bind: [subscriptionId, PAYMENT_REMINDER_MAX] },
      );
      expect(await mine()).toBeUndefined();
      const last = (
        (await sequelize.query(
          'SELECT payment_reminder_at FROM billing.subscriptions WHERE id=$1',
          { bind: [subscriptionId] },
        )) as [{ payment_reminder_at: Date }[], unknown]
      )[0][0]!.payment_reminder_at.toISOString();
      await expect(
        repository.claimPaymentReminder(subscriptionId, last),
      ).resolves.toBe(false);

      const sync = (status: string, previous: string) =>
        repository.saveSync(
          account,
          [
            {
              id: subscriptionId,
              providerSubscriptionId: randomUUID(),
              status,
              paidUntil: null,
              checkoutUrl: null,
              expected: { status: previous, paidUntil: null },
            },
          ],
          'free',
        );
      await sync('ACTIVE', 'AWAITING_PAYMENT');
      await sync('PAST_DUE', 'ACTIVE');
      expect(await mine()).toMatchObject({
        status: 'PAST_DUE',
        remindersSent: 0,
        lastReminderAt: null,
      });
    });
  },
);
