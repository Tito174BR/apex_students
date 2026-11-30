import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresAdminRepository } from '../admin/postgres-admin.repository.js';
import { PostgresAuthRepository } from './postgres-auth.repository.js';

// Teste de integração: npm run test:integration (exige TEST_DATABASE_URL migrado)
const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  'portão do closed beta (PostgreSQL real, BR-BETA-006)',
  () => {
    let sequelize: Sequelize;
    let database: RlsDatabaseContext;
    let auth: PostgresAuthRepository;
    let userId = '';
    const tag = randomUUID();
    const email = `gate-${tag}@example.test`;
    // Pela dona da tabela, como a equipe faria direto no banco.
    const setGate = (enabled: boolean) =>
      sequelize.query('UPDATE platform.closed_beta_gate SET enabled = $1', {
        bind: [enabled],
      });

    beforeAll(async () => {
      sequelize = new Sequelize(databaseUrl!, {
        dialect: 'postgres',
        logging: false,
      });
      database = new RlsDatabaseContext(sequelize);
      auth = new PostgresAuthRepository(database);
      const account = await auth.createPasswordAccount({
        email,
        passwordHash:
          '$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHQ$aGFzaGhhc2hoYXNoaGFzaGhhc2g',
        status: 'ACTIVE',
        emailVerified: true,
        name: 'Portão',
        birthDate: '2000-01-01',
        username: `gate${tag.slice(0, 8)}`,
        discriminator: '0001',
        termsVersion: 'test',
      });
      userId = account.id;
    });

    afterAll(async () => {
      await setGate(false);
      await sequelize.query(
        'DELETE FROM platform.admin_actions WHERE admin_id=$1',
        { bind: [userId] },
      );
      await sequelize.query(
        'DELETE FROM identity.closed_beta_invites WHERE email=$1',
        { bind: [email] },
      );
      await sequelize.query(
        'DELETE FROM identity.organizations WHERE created_by=$1',
        { bind: [userId] },
      );
      await sequelize.query('DELETE FROM identity.users WHERE id=$1', {
        bind: [userId],
      });
      await sequelize.close();
    });

    it('ligado por SQL barra conta sem convite; o convite libera', async () => {
      await setGate(false);
      expect((await auth.findByIdForUser(userId))?.closedBetaLocked).toBe(
        false,
      );
      await setGate(true);
      expect((await auth.findByIdForUser(userId))?.closedBetaLocked).toBe(true);
      expect(await auth.closedBetaAdmission(email.toUpperCase(), null)).toEqual(
        { gateEnabled: true, openInvite: false, inviteTokenMatches: false },
      );
      await sequelize.query(
        'INSERT INTO identity.closed_beta_invites (email, token_hash) VALUES ($1, $2)',
        { bind: [email, 'hash-do-link'] },
      );
      expect((await auth.findByIdForUser(userId))?.closedBetaLocked).toBe(
        false,
      );
      // O cadastro só prova o convite com o hash do token do link daquele e-mail.
      expect(await auth.closedBetaAdmission(email, null)).toEqual({
        gateEnabled: true,
        openInvite: true,
        inviteTokenMatches: false,
      });
      expect(
        (await auth.closedBetaAdmission(email, 'outro-hash'))
          .inviteTokenMatches,
      ).toBe(false);
      expect(
        (await auth.closedBetaAdmission(email, 'hash-do-link'))
          .inviteTokenMatches,
      ).toBe(true);
    });

    it('a API só muda o portão como privilegiada, com auditoria', async () => {
      const changed = await database.runAsUser(userId, 'STUDENT', (client) =>
        client.query('UPDATE platform.closed_beta_gate SET enabled = false'),
      );
      expect(changed.rowCount).toBe(0);

      await new PostgresAdminRepository(database).setClosedBetaGate(
        userId,
        false,
        'teste de integração',
      );
      const [rows] = await sequelize.query(
        `SELECT g.enabled, g.updated_by, a.action FROM platform.closed_beta_gate g
         JOIN platform.admin_actions a ON a.admin_id = g.updated_by AND a.target_id = 'GATE'`,
      );
      expect(rows).toEqual([
        {
          enabled: false,
          updated_by: userId,
          action: 'DISABLE_CLOSED_BETA_GATE',
        },
      ]);
    });
  },
);
