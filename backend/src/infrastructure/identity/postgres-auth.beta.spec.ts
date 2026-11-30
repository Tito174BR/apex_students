import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BETA_PLAN, betaExpiresAt } from '../../core/subscription/beta.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresAuthRepository } from './postgres-auth.repository.js';

// Roda só com um banco migrado: DATABASE_URL=... npm run test:unit --workspace backend
const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)('beta: plano gravado na entrada', () => {
  let sequelize: Sequelize;
  let repository: PostgresAuthRepository;
  const tag = randomUUID();
  const users: string[] = [];

  beforeAll(() => {
    sequelize = new Sequelize(databaseUrl!, {
      dialect: 'postgres',
      logging: false,
    });
    repository = new PostgresAuthRepository(new RlsDatabaseContext(sequelize));
  });

  afterAll(async () => {
    for (const id of users) {
      // A organização criada junto com a conta segura o usuário (ON DELETE RESTRICT).
      await sequelize.query(
        'DELETE FROM identity.organizations WHERE created_by=$1',
        { bind: [id] },
      );
      await sequelize.query('DELETE FROM identity.users WHERE id=$1', {
        bind: [id],
      });
    }
    await sequelize.close();
  });

  async function newUser(name: string): Promise<string> {
    const account = await repository.createPasswordAccount({
      email: `${name}-${tag}@example.test`,
      passwordHash:
        '$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHQ$aGFzaGhhc2hoYXNoaGFzaGhhc2g',
      status: 'ACTIVE',
      emailVerified: true,
      name,
      birthDate: '2000-01-01',
      username: `${name}${tag.slice(0, 6)}`,
      discriminator: '0001',
      termsVersion: 'test',
    });
    users.push(account.id);
    return account.id;
  }

  it('quem entra no beta fica no Pro, e o SQL de subida para Apex da documentação funciona', async () => {
    const userId = await newUser('betapro');
    const now = new Date();
    await repository.enrollBeta({
      userId,
      plan: BETA_PLAN,
      enrolledAt: now,
      expiresAt: betaExpiresAt(now),
    });

    const joined = await repository.findByIdForUser(userId);
    expect(joined?.plan).toBe('pro');
    expect(joined?.beta?.plan).toBe('pro');

    // docs/PLANOS_E_LIMITES.md, "Beta no Pro e como subir para o Apex", passo 3.
    await sequelize.query(
      "UPDATE identity.beta_enrollments SET plan = 'apex' WHERE plan = 'pro' AND expires_at > now() AND user_id = $1",
      { bind: [userId] },
    );
    const upgraded = await repository.findByIdForUser(userId);
    expect(upgraded?.plan).toBe('apex');
    expect(upgraded?.beta?.plan).toBe('apex');
  });
});
