import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresStudyTimeRepository } from './postgres-study-time.repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  'PostgresStudyTimeRepository (PostgreSQL real, BR-STUDY-011)',
  () => {
    let sequelize: Sequelize;
    let repository: PostgresStudyTimeRepository;
    const [alice, bob] = [randomUUID(), randomUUID()];

    beforeAll(async () => {
      sequelize = new Sequelize(databaseUrl!, {
        dialect: 'postgres',
        logging: false,
      });
      repository = new PostgresStudyTimeRepository(
        new RlsDatabaseContext(sequelize),
      );
      for (const id of [alice, bob])
        await sequelize.query(
          `INSERT INTO identity.users(id,email,role,status) VALUES($1,$2,'STUDENT','ACTIVE')`,
          { bind: [id, `st-${id}@example.test`] },
        );
    });

    afterAll(async () => {
      await sequelize?.close();
    });

    it('cria, soma e mantém cada conta isolada', async () => {
      expect(await repository.get(alice, 'STUDENT')).toBeNull();
      const now = new Date('2026-11-12T12:00:00Z').toISOString();
      await repository.update(alice, 'STUDENT', () => ({
        usedSeconds: 30,
        lastActivityAt: now,
      }));
      await repository.update(alice, 'STUDENT', (current) => ({
        usedSeconds: (current?.usedSeconds ?? 0) + 30,
        lastActivityAt: now,
      }));
      expect(await repository.get(alice, 'STUDENT')).toEqual({
        usedSeconds: 60,
        lastActivityAt: now,
      });
      expect(await repository.get(bob, 'STUDENT')).toBeNull();
    });
  },
);
