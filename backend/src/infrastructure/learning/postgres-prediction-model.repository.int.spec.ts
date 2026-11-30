import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  trainCorrectnessModel,
  type TrainingReport,
} from '../../core/study/correctness-model.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresPredictionModelRepository } from './postgres-prediction-model.repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
// Datas fora do uso real para achar só as sessões deste teste no banco compartilhado.
const DAY1 = '2001-01-01T10:00:00.000Z';
const DAY2 = '2001-01-03T10:00:00.000Z';

describe.skipIf(!databaseUrl)(
  'PostgresPredictionModelRepository (PostgreSQL real, BR-STUDY-013)',
  () => {
    let sequelize: Sequelize;
    let database: RlsDatabaseContext;
    let repository: PostgresPredictionModelRepository;
    const suffix = randomUUID().slice(0, 8);
    const studentId = randomUUID();
    const adminId = randomUUID();
    const subjectCode = `ML_${suffix.toUpperCase()}`;
    let subjectId = '';
    let topicId = '';
    const versions = [`it-${suffix}-a`, `it-${suffix}-b`, `it-${suffix}-c`];

    function report(version: string, eligible: boolean): TrainingReport {
      const metrics = { sessions: 1, questions: 10, logLoss: 0.5, brier: 0.2 };
      return {
        model: trainCorrectnessModel(
          [{ before: null, at: DAY1, correct: 5, total: 10 }],
          version,
        ),
        trainedOn: metrics,
        holdout: metrics,
        baselineHoldout: metrics,
        eligible,
        reason: eligible ? 'ok' : 'não',
      };
    }

    beforeAll(async () => {
      sequelize = new Sequelize(databaseUrl!, {
        dialect: 'postgres',
        logging: false,
      });
      database = new RlsDatabaseContext(sequelize);
      repository = new PostgresPredictionModelRepository(database);
      await sequelize.query(
        `INSERT INTO identity.users(id,email,role,status)
         VALUES($1,$2,'STUDENT','ACTIVE'),($3,$4,'ADMIN','ACTIVE')`,
        {
          bind: [
            studentId,
            `ml-${studentId}@example.test`,
            adminId,
            `ml-${adminId}@example.test`,
          ],
        },
      );
      await sequelize.query(
        `INSERT INTO identity.student_profiles(user_id,display_name) VALUES($1,'Teste ML')`,
        { bind: [studentId] },
      );
      const [[subject]] = (await sequelize.query(
        `INSERT INTO catalog.subjects(code,name) VALUES($1,'ML') RETURNING id`,
        { bind: [subjectCode] },
      )) as [{ id: string }[], unknown];
      subjectId = subject!.id;
      const [[topic]] = (await sequelize.query(
        `INSERT INTO catalog.topics(subject_id,code,name) VALUES($1,'T1','Tópico ML') RETURNING id`,
        { bind: [subjectId] },
      )) as [{ id: string }[], unknown];
      topicId = topic!.id;
      await sequelize.query(
        `INSERT INTO learning.session_outcomes(
           idempotency_key, student_id, topic_id, completed_at, minutes,
           correct_answers, total_questions, guessed_answers, confidence,
           resulting_status, resulting_mastery, resulting_review_stage, resulting_next_review_at)
         VALUES (gen_random_uuid(), $1, $2, $3, 20, 6, 10, 1, 3, 'LEARNING', 0.5, 1, $4),
                (gen_random_uuid(), $1, $2, $5, 20, 9, 10, 0, 4, 'REVIEWING', 0.8, 2, NULL)`,
        { bind: [studentId, topicId, DAY1, '2001-01-02T10:00:00.000Z', DAY2] },
      );
    });

    afterAll(async () => {
      await sequelize.query(
        'DELETE FROM learning.prediction_models WHERE version = ANY($1)',
        { bind: [versions] },
      );
      await sequelize.query(
        'DELETE FROM learning.session_outcomes WHERE student_id=$1',
        { bind: [studentId] },
      );
      await sequelize.query('DELETE FROM catalog.topics WHERE id=$1', {
        bind: [topicId],
      });
      await sequelize.query('DELETE FROM catalog.subjects WHERE id=$1', {
        bind: [subjectId],
      });
      await sequelize.query('DELETE FROM identity.users WHERE id = ANY($1)', {
        bind: [[studentId, adminId]],
      });
      await sequelize.close();
    });

    it('monta cada amostra com o estado gravado pela sessão anterior (LAG)', async () => {
      const mine = (await repository.trainingSamples()).filter((s) =>
        [DAY1, DAY2].includes(s.at),
      );
      expect(mine).toEqual([
        { at: DAY1, correct: 5, total: 10, before: null },
        {
          at: DAY2,
          correct: 9,
          total: 10,
          before: {
            mastery: 0.5,
            sessions: 1,
            reviewStage: 1,
            lastStudiedAt: DAY1,
            nextReviewAt: '2001-01-02T10:00:00.000Z',
          },
        },
      ]);
    });

    it('grava candidato e só promove com ADMIN ativo e candidato elegível', async () => {
      const [a, b, c] = versions as [string, string, string];
      await repository.saveCandidate(
        report(a, true),
        adminId,
        'teste de integração',
      );
      await repository.saveCandidate(
        report(b, true),
        adminId,
        'teste de integração',
      );
      await repository.saveCandidate(
        report(c, false),
        adminId,
        'teste de integração',
      );

      await expect(
        repository.promote(a, studentId, 'teste de integração'),
      ).rejects.toThrow(/ADMIN/);
      await expect(
        repository.promote(c, adminId, 'teste de integração'),
      ).rejects.toThrow(/baseline/);
      await expect(
        repository.promote('nao-existe', adminId, 'teste de integração'),
      ).rejects.toThrow(/not found/);

      await repository.promote(a, adminId, 'teste de integração');
      expect((await repository.active())?.version).toBe(a);
      await repository.promote(b, adminId, 'teste de integração');
      expect((await repository.active())?.version).toBe(b);

      const [rows] = await sequelize.query(
        `SELECT version, status, promoted_by FROM learning.prediction_models
          WHERE version = ANY($1) ORDER BY version`,
        { bind: [versions] },
      );
      expect(rows).toEqual([
        { version: a, status: 'RETIRED', promoted_by: adminId },
        { version: b, status: 'ACTIVE', promoted_by: adminId },
        { version: c, status: 'CANDIDATE', promoted_by: null },
      ]);

      const listed = (await repository.list()).filter((m) =>
        versions.includes(m.version),
      );
      expect(listed.find((m) => m.version === b)).toMatchObject({
        status: 'ACTIVE',
        promotedBy: adminId,
        metrics: { eligible: true, holdout: { questions: 10 } },
      });
      expect(listed.find((m) => m.version === c)).toMatchObject({
        status: 'CANDIDATE',
        promotedAt: null,
        metrics: { eligible: false, reason: 'não' },
      });
      expect(listed[0]!.trainedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

      const [audit] = (await sequelize.query(
        `SELECT action, target_id, admin_id FROM platform.admin_actions
         WHERE target_type = 'PREDICTION_MODEL' AND target_id = ANY($1)
         ORDER BY action, target_id`,
        { bind: [[b, c]] },
      )) as [
        Array<{ action: string; target_id: string; admin_id: string }>,
        unknown,
      ];
      expect(audit).toEqual([
        { action: 'PROMOTE_PREDICTION_MODEL', target_id: b, admin_id: adminId },
        { action: 'TRAIN_PREDICTION_MODEL', target_id: b, admin_id: adminId },
        { action: 'TRAIN_PREDICTION_MODEL', target_id: c, admin_id: adminId },
      ]);
    });

    it('RLS: aluno vê só o modelo ativo e não grava nem altera modelos', async () => {
      const seen = await database.runAsUser(studentId, 'STUDENT', (client) =>
        client.query<{ version: string; status: string }>(
          `SELECT version, status FROM learning.prediction_models WHERE version = ANY($1)`,
          [versions],
        ),
      );
      expect(seen.rows).toEqual([{ version: versions[1], status: 'ACTIVE' }]);

      await expect(
        database.runAsUser(studentId, 'STUDENT', (client) =>
          client.query(
            `INSERT INTO learning.prediction_models(version,kind,features,bias,weights,metrics)
             VALUES ('it-hack','topic-correctness','[]','0','[]','{}')`,
          ),
        ),
      ).rejects.toThrow();
      const updated = await database.runAsUser(studentId, 'STUDENT', (client) =>
        client.query(
          `UPDATE learning.prediction_models SET status='RETIRED' WHERE version = ANY($1)`,
          [versions],
        ),
      );
      expect(updated.rowCount).toBe(0);
    });

    it('recusa versão fora do padrão e INSERT já ativo', async () => {
      await expect(
        database.runAsService((client) =>
          client.query(
            `INSERT INTO learning.prediction_models(version,kind,features,bias,weights,metrics)
             VALUES ('V 1','topic-correctness','[]','0','[]','{}')`,
          ),
        ),
      ).rejects.toThrow();
      await expect(
        database.runAsService((client) =>
          client.query(
            `INSERT INTO learning.prediction_models(version,kind,features,bias,weights,metrics,status,promoted_at)
             VALUES ('it-direto','topic-correctness','[]','0','[]','{}','ACTIVE',now())`,
          ),
        ),
      ).rejects.toThrow();
    });
  },
);
