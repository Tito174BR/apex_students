import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresTutorConversationRepository } from './postgres-tutor-conversation.repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  'PostgresTutorConversationRepository resumo (PostgreSQL real, migration 034)',
  () => {
    let sequelize: Sequelize;
    let repository: PostgresTutorConversationRepository;
    const owner = randomUUID();
    const other = randomUUID();
    const orgA = randomUUID();
    const orgB = randomUUID();
    let conversationId: string;

    beforeAll(async () => {
      sequelize = new Sequelize(databaseUrl!, {
        dialect: 'postgres',
        logging: false,
      });
      repository = new PostgresTutorConversationRepository(
        new RlsDatabaseContext(sequelize),
      );
      for (const id of [owner, other]) {
        await sequelize.query(
          `INSERT INTO identity.users(id,email,role,status) VALUES($1,$2,'STUDENT','ACTIVE')`,
          { bind: [id, `summary-${id}@example.test`] },
        );
        await sequelize.query(
          `INSERT INTO identity.student_profiles(user_id,display_name) VALUES($1,'Teste resumo')`,
          { bind: [id] },
        );
      }
      for (const [org, user] of [
        [orgA, owner],
        [orgB, other],
      ] as const) {
        await sequelize.query(
          `INSERT INTO identity.organizations(id,name,slug,created_by) VALUES($1,'Org teste',$2,$3)`,
          { bind: [org, `org-${org}`, user] },
        );
        await sequelize.query(
          `INSERT INTO identity.organization_members(organization_id,user_id,role) VALUES($1,$2,'OWNER')`,
          { bind: [org, user] },
        );
      }
      conversationId = (
        await repository.create(owner, 'STUDENT', orgA, { title: 'Frações' })
      ).id;
    });

    afterAll(async () => {
      await sequelize.query(
        'DELETE FROM ai.conversations WHERE student_id = ANY($1::uuid[])',
        { bind: [[owner, other]] },
      );
      await sequelize.query(
        'DELETE FROM identity.organizations WHERE id = ANY($1::uuid[])',
        { bind: [[orgA, orgB]] },
      );
      await sequelize.query(
        'DELETE FROM identity.users WHERE id = ANY($1::uuid[])',
        { bind: [[owner, other]] },
      );
      await sequelize.close();
    });

    it('começa sem resumo, grava e lê sob o tenant do dono', async () => {
      await expect(
        repository.summary(owner, 'STUDENT', orgA, conversationId),
      ).resolves.toBeNull();
      await expect(
        repository.saveSummary(
          owner,
          'STUDENT',
          orgA,
          conversationId,
          { content: 'Revisou frações.', covers: 8 },
          0,
        ),
      ).resolves.toBe(true);
      await expect(
        repository.summary(owner, 'STUDENT', orgA, conversationId),
      ).resolves.toEqual({ content: 'Revisou frações.', covers: 8 });
    });

    it('não sobrescreve quando outra compactação chegou antes', async () => {
      await expect(
        repository.saveSummary(
          owner,
          'STUDENT',
          orgA,
          conversationId,
          { content: 'atrasado', covers: 6 },
          0,
        ),
      ).resolves.toBe(false);
    });

    it('outro usuário/organização não lê nem grava o resumo', async () => {
      await expect(
        repository.summary(other, 'STUDENT', orgB, conversationId),
      ).resolves.toBeNull();
      await expect(
        repository.saveSummary(
          other,
          'STUDENT',
          orgB,
          conversationId,
          { content: 'invasão', covers: 20 },
          8,
        ),
      ).resolves.toBe(false);
      await expect(
        repository.summary(owner, 'STUDENT', orgA, conversationId),
      ).resolves.toEqual({ content: 'Revisou frações.', covers: 8 });
    });

    it('a constraint recusa resumo acima de 2000 caracteres', async () => {
      await expect(
        sequelize.query(
          `UPDATE ai.conversations SET summary = repeat('x', 2001) WHERE id = $1`,
          { bind: [conversationId] },
        ),
      ).rejects.toThrow(/conversations_summary_check/);
    });
  },
);
