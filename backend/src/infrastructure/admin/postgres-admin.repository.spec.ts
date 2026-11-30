import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresAuthRepository } from '../identity/postgres-auth.repository.js';
import { PostgresFeedbackRepository } from '../feedback/postgres-feedback.repository.js';
import { PostgresAdminRepository } from './postgres-admin.repository.js';

// Roda só com um banco migrado até a 051: DATABASE_URL=... npm run test:unit --workspace backend
const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  'PostgresAdminRepository e-mails enviados',
  () => {
    let sequelize: Sequelize;
    let repository: PostgresAdminRepository;
    let adminId: string;
    const tag = randomUUID();

    beforeAll(async () => {
      sequelize = new Sequelize(databaseUrl!, {
        dialect: 'postgres',
        logging: false,
      });
      const database = new RlsDatabaseContext(sequelize);
      repository = new PostgresAdminRepository(database);
      const account = await new PostgresAuthRepository(
        database,
      ).createPasswordAccount({
        email: `admin-mail-${tag}@example.test`,
        passwordHash:
          '$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHQ$aGFzaGhhc2hoYXNoaGFzaGhhc2g',
        status: 'ACTIVE',
        emailVerified: true,
        name: 'Admin Mail',
        birthDate: '2000-01-01',
        username: `adminmail${tag.slice(0, 6)}`,
        discriminator: '0001',
        termsVersion: 'test',
      });
      adminId = account.id;
    });

    afterAll(async () => {
      // A organização criada junto com a conta segura o usuário (ON DELETE RESTRICT).
      await sequelize.query(
        'DELETE FROM identity.organizations WHERE created_by=$1',
        { bind: [adminId] },
      );
      await sequelize.query('DELETE FROM identity.users WHERE id=$1', {
        bind: [adminId],
      });
      await sequelize.close();
    });

    // Regressão: o app_runtime só lia platform.sent_emails e a política só deixava o papel SERVICE
    // inserir, então todo envio do painel falhava ao registrar (migration 051).
    it('grava o e-mail enviado, lê de volta e deixa a ação na auditoria', async () => {
      const subject = `Aviso ${tag}`;
      await repository.recordSentEmail(
        adminId,
        {
          to: 'aluno@example.test',
          cc: null,
          subject,
          html: '<p>enviado</p>',
          text: 'enviado',
        },
        '<msg@example.test>',
        'comunicado de teste',
      );

      const listed = await repository.listSentEmails(adminId, {
        offset: 0,
        pageSize: 50,
      });
      const row = listed.items.find((item) => item.subject === subject);
      expect(row).toBeDefined();
      const stored = await repository.sentEmail(adminId, row!.id);
      expect(stored).toMatchObject({
        html: '<p>enviado</p>',
        text: 'enviado',
        messageId: '<msg@example.test>',
      });

      const actions = await repository.listActions(adminId, 20);
      expect(actions).toContainEqual(
        expect.objectContaining({
          action: 'SEND_EMAIL',
          targetType: 'EMAIL',
          targetId: row!.id,
          reason: 'comunicado de teste',
        }),
      );
    });

    // Captura de tela do reporte: o aluno anexa, a equipe vê a flag e lê só a chave e o tipo.
    it('feedback com captura: a lista da equipe marca, e a rota acha a chave certa', async () => {
      const database = new RlsDatabaseContext(sequelize);
      const student = await new PostgresAuthRepository(
        database,
      ).createPasswordAccount({
        email: `aluno-shot-${tag}@example.test`,
        passwordHash:
          '$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHQ$aGFzaGhhc2hoYXNoaGFzaGhhc2g',
        status: 'ACTIVE',
        emailVerified: true,
        name: 'Aluno Shot',
        birthDate: '2000-01-01',
        username: `alunoshot${tag.slice(0, 6)}`,
        discriminator: '0002',
        termsVersion: 'test',
      });
      try {
        const feedback = new PostgresFeedbackRepository(database);
        const key = `feedback/${student.id}/${randomUUID()}.png`;
        const withShot = await feedback.create(
          student.id,
          'STUDENT',
          {
            category: 'bug',
            message: `Reporte com captura ${tag}`,
            page: '/aprender',
          },
          'ua',
          { key, contentType: 'image/png' },
        );
        const without = await feedback.create(
          student.id,
          'STUDENT',
          {
            category: 'bug',
            message: `Reporte sem captura ${tag}`,
            page: '/aprender',
          },
          'ua',
        );

        const list = await repository.listFeedback(adminId, {
          status: null,
          page: { offset: 0, pageSize: 100 },
        });
        expect(
          list.items.find((f) => f.id === withShot.id)?.hasScreenshot,
        ).toBe(true);
        expect(list.items.find((f) => f.id === without.id)?.hasScreenshot).toBe(
          false,
        );

        expect(
          await repository.feedbackScreenshot(adminId, withShot.id),
        ).toEqual({
          key,
          contentType: 'image/png',
        });
        expect(
          await repository.feedbackScreenshot(adminId, without.id),
        ).toBeNull();
        // Tipo fora da lista não entra no banco (restrição da migration 055).
        await expect(
          feedback.create(
            student.id,
            'STUDENT',
            { category: 'bug', message: `Tipo ruim ${tag}`, page: null },
            null,
            { key: 'feedback/x/y.svg', contentType: 'image/svg+xml' },
          ),
        ).rejects.toThrow();
      } finally {
        await sequelize.query(
          'DELETE FROM identity.organizations WHERE created_by=$1',
          { bind: [student.id] },
        );
        await sequelize.query('DELETE FROM identity.users WHERE id=$1', {
          bind: [student.id],
        });
      }
    });
  },
);
