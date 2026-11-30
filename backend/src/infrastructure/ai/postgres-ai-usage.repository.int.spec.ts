import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresAiUsageRepository } from './postgres-ai-usage.repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  'PostgresAiUsageRepository (PostgreSQL real)',
  () => {
    let sequelize: Sequelize;
    let repository: PostgresAiUsageRepository;
    const userId = randomUUID();

    beforeAll(async () => {
      sequelize = new Sequelize(databaseUrl!, {
        dialect: 'postgres',
        logging: false,
      });
      repository = new PostgresAiUsageRepository(
        new RlsDatabaseContext(sequelize),
      );
      await sequelize.query(
        `INSERT INTO identity.users(id,email,role,status) VALUES($1,$2,'STUDENT','ACTIVE')`,
        { bind: [userId, `ai-usage-${userId}@example.test`] },
      );
      await sequelize.query(
        `INSERT INTO identity.student_profiles(user_id,display_name) VALUES($1,'Teste IA')`,
        { bind: [userId] },
      );
    });

    afterAll(async () => {
      await sequelize.query('DELETE FROM ai.usage_events WHERE student_id=$1', {
        bind: [userId],
      });
      await sequelize.query('DELETE FROM identity.users WHERE id=$1', {
        bind: [userId],
      });
      await sequelize.close();
    });

    it('reserva, finaliza com provedor/modelo/custo e debita os tokens cobrados', async () => {
      const reservation = await repository.reserve(
        userId,
        'tutor.chat',
        () => true,
      );
      expect(reservation.id).not.toBeNull();

      await repository.finalize(userId, reservation.id!, {
        provider: 'groq',
        model: 'openai/gpt-oss-120b',
        operation: 'tutor.chat',
        promptTokens: 700,
        completionTokens: 400,
        billedTokens: 1_650,
        estimatedCostUsd: 0.000345,
        latencyMs: 900,
      });

      const [rows] = await sequelize.query(
        `SELECT provider, model, prompt_tokens, completion_tokens, billed_tokens,
              estimated_cost_usd::text AS cost, success
         FROM ai.usage_events WHERE student_id=$1`,
        { bind: [userId] },
      );
      expect(rows).toEqual([
        {
          provider: 'groq',
          model: 'openai/gpt-oss-120b',
          prompt_tokens: 700,
          completion_tokens: 400,
          billed_tokens: 1_650,
          cost: '0.00034500',
          success: true,
        },
      ]);
      await expect(
        repository.counters(userId, 'STUDENT'),
      ).resolves.toMatchObject({
        tokensThisMonth: 1_650,
        questionsToday: 1,
      });
    });

    it('recusa custo negativo pela constraint da migration 033', async () => {
      await expect(
        sequelize.query(
          `INSERT INTO ai.usage_events(student_id,provider,model,operation,success,estimated_cost_usd)
         VALUES($1,'groq','x','tutor.chat',true,-1)`,
          { bind: [userId] },
        ),
      ).rejects.toThrow(/usage_events_estimated_cost_check/);
    });
  },
);
