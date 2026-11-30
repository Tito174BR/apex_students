import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresBillingRepository } from './postgres-billing.repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  'PostgresBillingRepository gateway events',
  () => {
    let sequelize: Sequelize;
    let repository: PostgresBillingRepository;
    const userId = randomUUID();
    const localSubscriptionId = randomUUID();
    const providerSubscriptionId = randomUUID();
    const eventId = randomUUID();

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
       VALUES($1,$2,'STUDENT','ACTIVE')`,
        { bind: [userId, `billing-event-${userId}@example.test`] },
      );
      await sequelize.query(
        `INSERT INTO billing.subscriptions
         (id,user_id,plan,method,idempotency_key,provider_subscription_id,status)
       VALUES($1,$2,'pro','PIX',$3,$4,'AWAITING_PAYMENT')`,
        {
          bind: [
            localSubscriptionId,
            userId,
            `event-${randomUUID()}`,
            providerSubscriptionId,
          ],
        },
      );
    });

    afterAll(async () => {
      await sequelize.query('DELETE FROM identity.users WHERE id=$1', {
        bind: [userId],
      });
      await sequelize.close();
    });

    it('resolves the owner and deduplicates the gateway event', async () => {
      await expect(
        repository.findGatewayEventTarget(providerSubscriptionId),
      ).resolves.toEqual({
        localSubscriptionId,
        account: { id: userId, role: 'STUDENT', plan: 'free' },
      });
      await expect(repository.gatewayEventProcessed(eventId)).resolves.toBe(
        false,
      );
      await expect(
        repository.recordGatewayEvent(eventId, localSubscriptionId),
      ).resolves.toBe(true);
      await expect(repository.gatewayEventProcessed(eventId)).resolves.toBe(
        true,
      );
      await expect(
        repository.recordGatewayEvent(eventId, localSubscriptionId),
      ).resolves.toBe(false);
    });

    it('não sobrescreve um estado gravado depois da leitura (ex.: estorno pelo webhook)', async () => {
      const update = (status: string, expected: string) => ({
        id: localSubscriptionId,
        providerSubscriptionId,
        status,
        paidUntil: null,
        checkoutUrl: null,
        expected: { status: expected, paidUntil: null },
      });
      const account = { id: userId, role: 'STUDENT' as const };
      // O webhook leu AWAITING_PAYMENT e grava o estorno primeiro.
      await repository.saveSync(
        account,
        [update('CANCELED', 'AWAITING_PAYMENT')],
        'free',
      );
      // A consulta lenta, que também leu AWAITING_PAYMENT, chega depois com ACTIVE.
      await repository.saveSync(
        account,
        [update('ACTIVE', 'AWAITING_PAYMENT')],
        'pro',
      );

      const [[row]] = (await sequelize.query(
        `SELECT s.status, u.plan FROM billing.subscriptions s
           JOIN identity.users u ON u.id = s.user_id WHERE s.id = $1`,
        { bind: [localSubscriptionId] },
      )) as [{ status: string; plan: string }[], unknown];
      expect(row).toEqual({ status: 'CANCELED', plan: 'free' });
    });
  },
);
