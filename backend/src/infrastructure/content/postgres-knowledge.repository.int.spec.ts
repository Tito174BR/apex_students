import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresKnowledgeRepository } from './postgres-knowledge.repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  'PostgresKnowledgeRepository.searchApproved (PostgreSQL real)',
  () => {
    let sequelize: Sequelize;
    let repository: PostgresKnowledgeRepository;
    const tag = randomUUID().slice(0, 8);
    const admin = randomUUID();

    beforeAll(async () => {
      sequelize = new Sequelize(databaseUrl!, {
        dialect: 'postgres',
        logging: false,
      });
      repository = new PostgresKnowledgeRepository(
        new RlsDatabaseContext(sequelize),
      );
      await sequelize.query(
        `INSERT INTO identity.users(id,email,role,status) VALUES($1,$2,'ADMIN','ACTIVE')`,
        { bind: [admin, `k-${admin}@e.test`] },
      );
      const chunks = [
        // O trecho certo: tem as 3 palavras do assunto.
        `ergonomia postura trabalho ${tag} cadeira ajustada e pausas`,
        // Fora do tema: só a palavra genérica "segurança".
        `segurança da informação ${tag} firewall e antivírus`,
      ];
      const source = await sequelize.query<{ id: string }>(
        `INSERT INTO content.sources(url,title,status) VALUES($1,'Fonte','REVIEW') RETURNING id`,
        { bind: [`https://e.test/${tag}`], type: 'SELECT' },
      );
      const sourceId = (source[0] as { id: string }).id;
      const doc = await sequelize.query<{ id: string }>(
        `INSERT INTO content.documents(source_id,storage_key,content_type,byte_size)
         VALUES($1,$2,'text/plain',10) RETURNING id`,
        { bind: [sourceId, `k/${tag}`], type: 'SELECT' },
      );
      const documentId = (doc[0] as { id: string }).id;
      for (const [ordinal, body] of chunks.entries())
        await sequelize.query(
          `INSERT INTO content.chunks(document_id,ordinal,body) VALUES($1,$2,$3)`,
          { bind: [documentId, ordinal, body] },
        );
      // A aprovação exige análise concluída e trechos válidos: só depois dos trechos.
      await sequelize.query(
        `UPDATE content.sources SET status='APPROVED', analyzed_at=now(), approved_at=now(), approved_by=$2 WHERE id=$1`,
        { bind: [sourceId, admin] },
      );
    });

    afterAll(async () => {
      await sequelize?.close();
    });

    it('acha o trecho do assunto mesmo faltando a palavra da disciplina, e não traz o que só tem a palavra genérica', async () => {
      const found = await repository.searchApproved(
        `Técnico Segurança Ergonomia trabalho ${tag}`,
        4,
      );
      expect(found.map((c) => c.body)).toEqual([
        expect.stringContaining('ergonomia postura'),
      ]);
    });

    it('com uma palavra só do assunto, não basta para um assunto de várias palavras', async () => {
      expect(
        await repository.searchApproved(
          `Segurança Ergonomia trabalho postura`,
          4,
        ),
      ).not.toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            body: expect.stringContaining('firewall'),
          }),
        ]),
      );
    });
  },
);
