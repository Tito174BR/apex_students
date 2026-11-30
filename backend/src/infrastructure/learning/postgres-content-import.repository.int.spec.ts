import { createHash, randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresContentImportRepository } from './postgres-content-import.repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  'PostgresContentImportRepository ligações e exclusão (PostgreSQL real, BR-IMPORT-007/008)',
  () => {
    let sequelize: Sequelize;
    let repository: PostgresContentImportRepository;
    const [alice, bob] = [randomUUID(), randomUUID()];
    const orgId = randomUUID();
    const documentId = randomUUID();
    const allow = () => undefined;

    const personalTopics = async (importId: string) => {
      const [rows] = await sequelize.query(
        `SELECT count(*)::int AS n FROM learning.personal_topics WHERE import_id = $1`,
        { bind: [importId] },
      );
      return (rows as { n: number }[])[0]!.n;
    };

    beforeAll(async () => {
      sequelize = new Sequelize(databaseUrl!, {
        dialect: 'postgres',
        logging: false,
      });
      repository = new PostgresContentImportRepository(
        new RlsDatabaseContext(sequelize),
      );
      for (const id of [alice, bob])
        await sequelize.query(
          `INSERT INTO identity.users(id,email,role,status) VALUES($1,$2,'STUDENT','ACTIVE')`,
          { bind: [id, `ci-${id}@example.test`] },
        );
      await sequelize.query(
        `INSERT INTO identity.organizations(id,name,slug,created_by) VALUES($1,'Org import',$2,$3)`,
        { bind: [orgId, `imp-${orgId.slice(0, 8)}`, alice] },
      );
      await sequelize.query(
        `INSERT INTO agent.documents(id,organization_id,owner_user_id,filename,content_type,content_hash,storage_key)
         VALUES($1,$2,$3,'apostila.md','text/markdown',$4,$5)`,
        {
          bind: [
            documentId,
            orgId,
            alice,
            createHash('sha256').update(documentId).digest('hex'),
            `test/${documentId}.md`,
          ],
        },
      );
    });

    afterAll(async () => {
      await sequelize?.close();
    });

    it('apagar remove os assuntos pessoais da importação, só os do dono', async () => {
      const mine = await repository.create(alice, 'STUDENT', 'md', allow, {
        documentId,
        organizationId: orgId,
      });
      const other = await repository.create(bob, 'STUDENT', 'md', allow);
      await repository.update(alice, 'STUDENT', mine, { status: 'ANALISADA' });
      await sequelize.query(
        `INSERT INTO learning.personal_topics(user_id,import_id,title) VALUES
           ($1,$2,'Química orgânica'),($1,$2,'Genética'),($3,$4,'Química orgânica')`,
        { bind: [alice, mine, bob, other] },
      );

      // Bob não apaga a importação da Alice (RLS + predicado).
      expect(await repository.erase(bob, 'STUDENT', mine)).toBe(false);
      expect(await personalTopics(mine)).toBe(2);

      expect(await repository.erase(alice, 'STUDENT', mine)).toBe(true);
      expect(await personalTopics(mine)).toBe(0);
      expect(await personalTopics(other)).toBe(1);
    });

    it('guarda os assuntos somados e lista por documento do Agent', async () => {
      const id = await repository.create(alice, 'STUDENT', 'md', allow, {
        documentId,
        organizationId: orgId,
      });
      const added = [randomUUID(), randomUUID()];
      await repository.update(alice, 'STUDENT', id, {
        status: 'APLICADA',
        addedTopicIds: added,
      });
      const list = await repository.listByAgentDocument(
        alice,
        'STUDENT',
        documentId,
      );
      expect(list[0]).toMatchObject({
        agentOrganizationId: orgId,
        id,
        agentDocumentId: documentId,
        addedTopicIds: added,
      });
      expect(
        await repository.listByAgentDocument(bob, 'STUDENT', documentId),
      ).toEqual([]);

      const another = await repository.create(alice, 'STUDENT', 'md', allow);
      expect(
        (
          await repository.topicsAddedByOthers(alice, 'STUDENT', another)
        ).sort(),
      ).toEqual([...added].sort());
      expect(
        await repository.topicsAddedByOthers(alice, 'STUDENT', id),
      ).toEqual([]);
      expect(
        await repository.topicsAddedByOthers(bob, 'STUDENT', another),
      ).toEqual([]);

      await repository.update(alice, 'STUDENT', id, {
        status: 'APLICADA',
        sourceText: 'Lei 8.112: regime disciplinar',
        analysisNotice: 'AI_UNAVAILABLE',
      });
      expect(await repository.sourceText(alice, 'STUDENT', id)).toBe(
        'Lei 8.112: regime disciplinar',
      );
      expect(await repository.sourceText(bob, 'STUDENT', id)).toBeNull();
      expect(
        (await repository.find(alice, 'STUDENT', id))?.analysisNotice,
      ).toBe('AI_UNAVAILABLE');
      expect(await repository.erase(alice, 'STUDENT', id)).toBe(true);
      expect(
        (await repository.find(alice, 'STUDENT', id))?.addedTopicIds,
      ).toEqual([]);
      expect(await repository.sourceText(alice, 'STUDENT', id)).toBeNull();
    });
  },
);
