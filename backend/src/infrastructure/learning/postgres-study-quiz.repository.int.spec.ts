import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresSharedStudyRepository } from './postgres-shared-study.repository.js';
import { PostgresStudyQuizRepository } from './postgres-study-quiz.repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  'PostgresStudyQuizRepository (PostgreSQL real, BR-STUDY-013)',
  () => {
    let sequelize: Sequelize;
    let repository: PostgresStudyQuizRepository;
    const [alice, bob] = [randomUUID(), randomUUID()];
    const questions = [
      {
        id: 'q1',
        prompt: 'Pergunta?',
        options: ['A', 'B', 'C', 'D'].map((key) => ({
          key,
          text: `Alt ${key}`,
        })),
        correctKey: 'A',
        concept: 'Clusters',
        explanation: 'Porque sim.',
      },
    ] as never;

    beforeAll(async () => {
      sequelize = new Sequelize(databaseUrl!, {
        dialect: 'postgres',
        logging: false,
      });
      repository = new PostgresStudyQuizRepository(
        new RlsDatabaseContext(sequelize),
      );
      for (const id of [alice, bob])
        await sequelize.query(
          `INSERT INTO identity.users(id,email,role,status) VALUES($1,$2,'STUDENT','ACTIVE')`,
          { bind: [id, `sq-${id}@example.test`] },
        );
    });

    afterAll(async () => {
      await sequelize?.close();
    });

    it('guarda o gabarito, grava as respostas uma vez e a aula, só para o dono', async () => {
      const id = await repository.create(alice, 'STUDENT', {
        topicId: 'personal:abc',
        topicTitle: 'Rancher',
        questions,
      });
      const found = await repository.find(alice, 'STUDENT', id);
      expect(found).toMatchObject({
        topicTitle: 'Rancher',
        answers: null,
        lesson: null,
      });
      expect(found!.questions[0]).toMatchObject({
        correctKey: 'A',
        concept: 'Clusters',
      });

      expect(
        await repository.saveAnswers(alice, 'STUDENT', id, { q1: 'A' }),
      ).toBe(true);
      // Segunda gravação não troca o que já foi respondido.
      expect(
        await repository.saveAnswers(alice, 'STUDENT', id, { q1: 'B' }),
      ).toBe(false);
      await repository.saveLesson(alice, 'STUDENT', id, '## Aula');
      expect(await repository.find(alice, 'STUDENT', id)).toMatchObject({
        answers: { q1: 'A' },
        lesson: '## Aula',
      });

      // Outra conta não lê nem altera.
      expect(await repository.find(bob, 'STUDENT', id)).toBeNull();
      expect(
        await repository.saveAnswers(bob, 'STUDENT', id, { q1: 'C' }),
      ).toBe(false);
    });

    const page = (n: number) => ({
      concept: `Ponto ${n}`,
      title: `Página ${n}`,
      content: `Texto ${n}`,
      answer: n % 2 ? `Resposta ${n}` : null,
    });
    const checks = ['c1', 'c2', 'c3'].map((id) => ({
      ...(questions as unknown as Record<string, unknown>[])[0]!,
      id,
    })) as never;

    it('aula em páginas e verificação: gravadas uma vez, só para o dono, e reaproveitadas no assunto', async () => {
      const topicId = `personal:${randomUUID()}`;
      const first = await repository.create(alice, 'STUDENT', {
        topicId,
        topicTitle: 'Kubernetes',
        questions,
      });
      expect(await repository.find(alice, 'STUDENT', first)).toMatchObject({
        lessonPages: null,
        checks: null,
        checkAnswers: null,
      });
      // Sem aula gerada ainda, a verificação não tem o que corrigir.
      expect(
        await repository.saveCheckAnswers(alice, 'STUDENT', first, { c1: 'A' }),
      ).toBe(false);

      const pages = [1, 2, 3, 4, 5].map(page);
      await repository.saveLessonPages(alice, 'STUDENT', first, {
        pages,
        checks,
      });
      // A segunda gravação não troca a aula que já está salva.
      await repository.saveLessonPages(alice, 'STUDENT', first, {
        pages: [page(9)],
        checks,
      });
      const stored = await repository.find(alice, 'STUDENT', first);
      expect(stored!.lessonPages).toEqual(pages);
      expect(stored!.checks).toHaveLength(3);

      expect(
        await repository.saveCheckAnswers(alice, 'STUDENT', first, { c1: 'A' }),
      ).toBe(true);
      expect(
        await repository.saveCheckAnswers(alice, 'STUDENT', first, { c1: 'B' }),
      ).toBe(false);
      expect(
        (await repository.find(alice, 'STUDENT', first))!.checkAnswers,
      ).toEqual({ c1: 'A' });

      // Outra conta não lê nem grava, e não enxerga o questionário para reaproveitar.
      expect(await repository.find(bob, 'STUDENT', first)).toBeNull();
      expect(
        await repository.saveCheckAnswers(bob, 'STUDENT', first, { c1: 'C' }),
      ).toBe(false);

      // O mais recente do assunto é o que o próximo sorteio evita repetir.
      const empty = await repository.create(alice, 'STUDENT', {
        topicId,
        topicTitle: 'Kubernetes',
        questions,
      });
      const recent = await repository.recentPromptsForTopic(
        alice,
        'STUDENT',
        topicId,
        2,
      );
      expect(recent).toEqual(
        expect.arrayContaining(
          questions.map((q: { prompt: string }) => q.prompt),
        ),
      );
      expect(empty).toBeTruthy();
      // Outra conta não enxerga os enunciados da primeira.
      expect(
        await repository.recentPromptsForTopic(bob, 'STUDENT', topicId, 2),
      ).toEqual([]);

      // Quando o assunto já tem aula compartilhada, o novo questionário já nasce com ela e a verificação, sem as respostas.
      const copy = await repository.create(alice, 'STUDENT', {
        topicId,
        topicTitle: 'Kubernetes',
        questions,
        lessonPages: pages,
        checks,
      });
      expect(await repository.find(alice, 'STUDENT', copy)).toMatchObject({
        answers: null,
        checkAnswers: null,
        lessonPages: pages,
      });
    });

    it('o catálogo dá nome e disciplina do assunto; id trocado ou inativo não é encontrado', async () => {
      const shared = new PostgresSharedStudyRepository(
        new RlsDatabaseContext(sequelize),
      );
      const [[subject]] = (await sequelize.query(
        `INSERT INTO catalog.subjects(code,name) VALUES($1,'DevOps') RETURNING id`,
        { bind: [`SQ_${randomUUID().slice(0, 8).toUpperCase()}`] },
      )) as [{ id: string }[], unknown];
      const [[topic]] = (await sequelize.query(
        `INSERT INTO catalog.topics(subject_id,code,name) VALUES($1,'T1','Rancher') RETURNING id`,
        { bind: [subject!.id] },
      )) as [{ id: string }[], unknown];
      expect(
        await shared.catalogTopic(alice, 'STUDENT', subject!.id, topic!.id),
      ).toEqual({ topic: 'Rancher', discipline: 'DevOps' });
      expect(
        await shared.catalogTopic(alice, 'STUDENT', randomUUID(), topic!.id),
      ).toBeNull();
      await sequelize.query(
        'UPDATE catalog.topics SET active = false WHERE id = $1',
        { bind: [topic!.id] },
      );
      expect(
        await shared.catalogTopic(alice, 'STUDENT', subject!.id, topic!.id),
      ).toBeNull();
      await sequelize.query('DELETE FROM catalog.topics WHERE id = $1', {
        bind: [topic!.id],
      });
      await sequelize.query('DELETE FROM catalog.subjects WHERE id = $1', {
        bind: [subject!.id],
      });
    });

    it('o conteúdo compartilhado é lido por qualquer conta, grava uma vez e não identifica quem pediu', async () => {
      const shared = new PostgresSharedStudyRepository(
        new RlsDatabaseContext(sequelize),
      );
      const key = `c:teste ${randomUUID()}`;
      expect(await shared.find(bob, 'STUDENT', key)).toBeNull();
      await shared.addQuestions(alice, 'STUDENT', {
        topicKey: key,
        topicTitle: 'Teste',
        questions,
        cap: 3,
      });
      // O banco cresce com a contribuição de outra conta, mas nunca passa do teto.
      await shared.addQuestions(bob, 'STUDENT', {
        topicKey: key,
        topicTitle: 'Outro',
        questions,
        cap: 3,
      });
      await shared.addQuestions(bob, 'STUDENT', {
        topicKey: key,
        topicTitle: 'Outro',
        questions: [...questions, ...questions] as never,
        cap: 3,
      });
      expect((await shared.find(bob, 'STUDENT', key))!.questions).toHaveLength(
        2,
      );
      await shared.saveLesson(bob, 'STUDENT', key, {
        pages: [{ concept: 'c', title: 't', content: 'x', answer: null }],
        checks: questions,
      });
      await shared.saveLesson(alice, 'STUDENT', key, {
        pages: [] as never,
        checks: [] as never,
      });
      const row = await shared.find(alice, 'STUDENT', key);
      expect(row!.lessonPages).toHaveLength(1);
      // Aula com mais de 30 dias não é servida e a próxima conta a regrava.
      await sequelize.query(
        `UPDATE learning.shared_study_content
            SET lesson_updated_at = now() - interval '31 days' WHERE topic_key = $1`,
        { bind: [key] },
      );
      const stale = await shared.find(alice, 'STUDENT', key);
      expect(stale!.lessonPages).toBeNull();
      expect(stale!.checks).toBeNull();
      await shared.saveLesson(alice, 'STUDENT', key, {
        pages: [
          { concept: 'c', title: 'nova', content: 'y', answer: null },
          { concept: 'd', title: 'nova 2', content: 'z', answer: null },
        ],
        checks: questions,
      });
      expect(
        (await shared.find(bob, 'STUDENT', key))!.lessonPages,
      ).toHaveLength(2);
      const columns = await sequelize.query(
        `SELECT column_name FROM information_schema.columns
          WHERE table_schema='learning' AND table_name='shared_study_content'`,
        { type: 'SELECT' },
      );
      expect(JSON.stringify(columns)).not.toContain('user');
    });
  },
);
