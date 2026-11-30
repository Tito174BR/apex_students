import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresAuthRepository } from './postgres-auth.repository.js';

// Teste de integração: npm run test:integration (exige TEST_DATABASE_URL migrado)
const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('PostgresAuthRepository sessões', () => {
  let sequelize: Sequelize;
  let repository: PostgresAuthRepository;
  let userId = '';
  const tag = randomUUID();
  const hash = (name: string) => `${name}-${tag}`;
  const future = () => new Date(Date.now() + 24 * 60 * 60 * 1000);

  beforeAll(async () => {
    sequelize = new Sequelize(databaseUrl!, {
      dialect: 'postgres',
      logging: false,
    });
    repository = new PostgresAuthRepository(new RlsDatabaseContext(sequelize));
    const account = await repository.createPasswordAccount({
      email: `sessions-${tag}@example.test`,
      passwordHash:
        '$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHQ$aGFzaGhhc2hoYXNoaGFzaGhhc2g',
      status: 'ACTIVE',
      emailVerified: true,
      name: 'Sessões',
      birthDate: '2000-01-01',
      username: `sess${tag.slice(0, 8)}`,
      discriminator: '0001',
      termsVersion: 'test',
    });
    userId = account.id;
  });

  afterAll(async () => {
    // O cadastro cria a organização pessoal (FK RESTRICT); ela sai antes do usuário.
    await sequelize.query(
      'DELETE FROM identity.organizations WHERE created_by=$1',
      { bind: [userId] },
    );
    await sequelize.query('DELETE FROM identity.users WHERE id=$1', {
      bind: [userId],
    });
    await sequelize.close();
  });

  const start = (name: string) =>
    repository.createSession({
      userId,
      refreshTokenHash: hash(name),
      expiresAt: future(),
      metadata: {},
    });
  const rotate = (from: string, to: string) =>
    repository.rotateSession({
      currentTokenHash: hash(from),
      nextTokenHash: hash(to),
      nextExpiresAt: future(),
    });
  const age = (name: string, seconds: number) =>
    sequelize.query(
      `UPDATE identity.auth_sessions SET rotated_at = now() - make_interval(secs => $2)
        WHERE refresh_token_hash = $1`,
      { bind: [hash(name), seconds] },
    );

  it('o token atual é trocado e o antigo deixa de ser o da sessão', async () => {
    await start('a0');
    const first = await rotate('a0', 'a1');
    expect(first?.rotated).toBe(true);
    // A próxima troca parte do token novo.
    expect((await rotate('a1', 'a2'))?.rotated).toBe(true);
  });

  it('duas renovações simultâneas com o mesmo token: uma troca, a outra só reconhece', async () => {
    await start('b0');
    const results = await Promise.all([
      rotate('b0', 'b1'),
      rotate('b0', 'b1x'),
    ]);

    expect(results.map((r) => r?.rotated).sort()).toEqual([false, true]);
    // O token que ficou é o do vencedor; o outro não foi gravado.
    expect(await rotate('b1', 'b2')).toMatchObject({ rotated: true });
  });

  it('o token antigo só vale por 15 segundos depois da troca', async () => {
    await start('c0');
    await rotate('c0', 'c1');
    expect(await rotate('c0', 'cx')).toMatchObject({ rotated: false });

    await age('c1', 60);
    expect(await rotate('c0', 'cy')).toBeNull();
  });

  it('sessão revogada não renova, nem com o token atual nem com o antigo', async () => {
    await start('d0');
    await rotate('d0', 'd1');
    await repository.revokeSession(hash('d1'));

    expect(await rotate('d1', 'd2')).toBeNull();
    expect(await rotate('d0', 'd2')).toBeNull();
  });

  it('a limpeza apaga sessões encerradas há mais de 7 dias e mantém as demais', async () => {
    await start('e-old');
    await start('e-live');
    await sequelize.query(
      `UPDATE identity.auth_sessions
          SET created_at = now() - interval '20 days',
              expires_at = now() - interval '8 days'
        WHERE refresh_token_hash = $1`,
      { bind: [hash('e-old')] },
    );

    expect(await repository.purgeExpiredSessions(7)).toBeGreaterThanOrEqual(1);

    const rows = await sequelize.query<{ refresh_token_hash: string }>(
      `SELECT refresh_token_hash FROM identity.auth_sessions
        WHERE refresh_token_hash = ANY($1)`,
      { bind: [[hash('e-old'), hash('e-live')]], type: 'SELECT' as never },
    );
    expect(rows.map((r) => r.refresh_token_hash)).toEqual([hash('e-live')]);
  });
});
