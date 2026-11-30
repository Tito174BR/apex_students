import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresRecommendationRepository } from './postgres-recommendation.repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  'PostgresRecommendationRepository (PostgreSQL real, BR-RECO-001)',
  () => {
    let sequelize: Sequelize;
    let database: RlsDatabaseContext;
    let topicId: string;
    let subjectId: string;
    const [student, admin] = [randomUUID(), randomUUID()];

    beforeAll(async () => {
      sequelize = new Sequelize(databaseUrl!, {
        dialect: 'postgres',
        logging: false,
      });
      database = new RlsDatabaseContext(sequelize);
      await sequelize.query(
        `INSERT INTO identity.users(id,email,role,status) VALUES
           ($1,$3,'STUDENT','ACTIVE'),($2,$4,'ADMIN','ACTIVE')`,
        {
          bind: [
            student,
            admin,
            `rs-${student}@example.test`,
            `ra-${admin}@example.test`,
          ],
        },
      );
      const [[subject]] = (await sequelize.query(
        `INSERT INTO catalog.subjects(code,name) VALUES($1,'Física') RETURNING id`,
        { bind: [`RC_${randomUUID().slice(0, 8).toUpperCase()}`] },
      )) as [{ id: string }[], unknown];
      subjectId = subject!.id;
      const [[topic]] = (await sequelize.query(
        `INSERT INTO catalog.topics(subject_id,code,name) VALUES($1,'T1','Cinemática') RETURNING id`,
        { bind: [subjectId] },
      )) as [{ id: string }[], unknown];
      topicId = topic!.id;
    });

    afterAll(async () => {
      await sequelize?.query('DELETE FROM catalog.topics WHERE id = $1', {
        bind: [topicId],
      });
      await sequelize?.query('DELETE FROM catalog.subjects WHERE id = $1', {
        bind: [subjectId],
      });
      await sequelize?.close();
    });

    it('busca uma vez por janela, só pendente entra e o aluno vê só o aprovado', async () => {
      const repository = new PostgresRecommendationRepository(database);
      expect(await repository.claimSearch(topicId, 3, 30)).toBe(true);
      expect(await repository.claimSearch(topicId, 3, 30)).toBe(false);

      const items = [
        { kind: 'VIDEO' as const, url: 'https://youtu.be/a', title: 'Aula' },
        { kind: 'BOOK' as const, url: 'https://x.org/l.pdf', title: 'Livro' },
      ];
      expect(await repository.addPending(topicId, items)).toBe(2);
      // Link repetido no assunto é ignorado.
      expect(await repository.addPending(topicId, items.slice(0, 1))).toBe(0);
      expect(await repository.approved(student, 'STUDENT', topicId)).toEqual(
        [],
      );

      const pending = await repository.forReview(admin, 'PENDING', 10);
      const video = pending.find((r) => r.url === 'https://youtu.be/a')!;
      expect(video).toMatchObject({
        topic: 'Cinemática',
        discipline: 'Física',
      });
      await repository.review(
        admin,
        video.id,
        'APPROVED',
        'Aula boa e gratuita.',
      );

      expect(
        (await repository.approved(student, 'STUDENT', topicId)).map(
          (r) => r.url,
        ),
      ).toEqual(['https://youtu.be/a']);
      const [audit] = (await sequelize.query(
        `SELECT action, target_type FROM platform.admin_actions WHERE target_id = $1`,
        { bind: [video.id], type: 'SELECT' },
      )) as { action: string; target_type: string }[];
      expect(audit).toEqual({
        action: 'APPROVE_RECOMMENDATION',
        target_type: 'RECOMMENDATION',
      });
    });

    it('aluno não grava nem aprova (RLS)', async () => {
      await expect(
        database.runAsUser(student, 'STUDENT', (client) =>
          client.query(
            `INSERT INTO learning.topic_recommendations (topic_id, kind, url, title)
             VALUES ($1, 'PAGE', 'https://evil.example/x', 'x')`,
            [topicId],
          ),
        ),
      ).rejects.toThrow();
      const changed = await database.runAsUser(student, 'STUDENT', (client) =>
        client.query(
          `UPDATE learning.topic_recommendations SET status = 'APPROVED' WHERE topic_id = $1`,
          [topicId],
        ),
      );
      expect(changed.rowCount).toBe(0);
    });

    it('sem teto de pesquisa no mês, não marca o assunto (tenta de novo depois)', async () => {
      const full = new PostgresRecommendationRepository(database, 0);
      const other = randomUUID();
      const [[topic]] = (await sequelize.query(
        `INSERT INTO catalog.topics(id,subject_id,code,name) VALUES($1,$2,'T2','Dinâmica') RETURNING id`,
        { bind: [other, subjectId] },
      )) as [{ id: string }[], unknown];
      expect(await full.claimSearch(topic!.id, 3, 30)).toBe(false);
      const [row] = (await sequelize.query(
        `SELECT 1 FROM learning.topic_recommendation_searches WHERE topic_id = $1`,
        { bind: [topic!.id], type: 'SELECT' },
      )) as unknown[];
      expect(row).toBeUndefined();
      await sequelize.query('DELETE FROM catalog.topics WHERE id = $1', {
        bind: [topic!.id],
      });
    });
  },
);
