import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { validateCatalogImport } from '../../core/content/catalog-import.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresOnboardingCatalogRepository } from '../catalog/postgres-onboarding-catalog.repository.js';
import { PostgresCatalogImportRepository } from './postgres-catalog-import.repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)(
  'PostgresCatalogImportRepository (PostgreSQL real, BR-CONTENT-007)',
  () => {
    let sequelize: Sequelize;
    let repository: PostgresCatalogImportRepository;
    let onboarding: PostgresOnboardingCatalogRepository;
    const suffix = randomUUID().slice(0, 8).toUpperCase();
    const submitterId = randomUUID();
    const reviewerId = randomUUID();

    function proposal(edition: number) {
      return validateCatalogImport({
        provenance: 'HUMAN_RESEARCH',
        researcher: 'Teste',
        source: {
          url: `https://example.gov.br/matriz-${suffix}-${edition}`,
          title: 'Matriz oficial de teste',
          authority: 'OFFICIAL',
        },
        program: {
          code: `IT_EXAM_${suffix}`,
          name: 'Prova de teste',
          goal: 'vestibular',
          isDefault: false,
          examBlueprint: {
            examCode: `IT_${suffix}`,
            examName: 'Prova de teste',
            edition,
            validFrom: '2000-01-01',
          },
        },
        subjects: [
          {
            code: `IT_MAT_${suffix}`,
            name: 'Matemática',
            topics: [{ code: 'FUNCOES', name: 'Funções' }],
          },
        ],
      });
    }

    async function submitAndApprove(edition: number) {
      const id = randomUUID();
      await repository.submit({
        id,
        userId: submitterId,
        role: 'REVIEWER',
        proposal: proposal(edition),
        storageKey: `test/${id}.json`,
        byteSize: 10,
        checksum: randomUUID(),
      });
      return repository.review({
        id,
        userId: reviewerId,
        role: 'REVIEWER',
        decision: 'APPROVED',
        notes: 'Conferido com a matriz.',
      });
    }

    beforeAll(async () => {
      sequelize = new Sequelize(databaseUrl!, {
        dialect: 'postgres',
        logging: false,
      });
      const database = new RlsDatabaseContext(sequelize);
      repository = new PostgresCatalogImportRepository(database);
      onboarding = new PostgresOnboardingCatalogRepository(database);
      await sequelize.query(
        `INSERT INTO identity.users(id,email,role,status)
         VALUES($1,$2,'REVIEWER','ACTIVE'),($3,$4,'REVIEWER','ACTIVE')`,
        {
          bind: [
            submitterId,
            `ci-${submitterId}@example.test`,
            reviewerId,
            `ci-${reviewerId}@example.test`,
          ],
        },
      );
    });

    afterAll(async () => {
      await sequelize?.close();
    });

    it('aprovação cria blueprint da fonte OFFICIAL e publica o programa de prova', async () => {
      await expect(submitAndApprove(2030)).resolves.toMatchObject({
        status: 'APPROVED',
      });

      const [rows] = (await sequelize.query(
        `SELECT b.version, b.edition, s.status AS source_status,
                (SELECT count(*) FROM exam.blueprint_subjects bs WHERE bs.blueprint_id = b.id)::int AS subjects,
                (SELECT count(*) FROM exam.blueprint_topics bt WHERE bt.blueprint_id = b.id)::int AS topics
         FROM catalog.programs p
         JOIN exam.blueprints b ON b.id = p.exam_blueprint_id
         JOIN content.sources s ON s.id = b.official_source_id
         WHERE p.code = $1`,
        { bind: [`IT_EXAM_${suffix}`] },
      )) as [
        Array<{
          version: number;
          edition: number;
          source_status: string;
          subjects: number;
          topics: number;
        }>,
        unknown,
      ];
      expect(rows).toEqual([
        {
          version: 1,
          edition: 2030,
          source_status: 'APPROVED',
          subjects: 1,
          topics: 1,
        },
      ]);

      const published = await onboarding.loadPublishedCatalog();
      const program = published.find((p) => p.code === `IT_EXAM_${suffix}`);
      expect(program?.subjects[0]?.topics.map((t) => t.name)).toEqual([
        'Funções',
      ]);
    });

    it('reimportar a mesma edição cria nova versão em vez de alterar a publicada', async () => {
      await submitAndApprove(2030);
      const [rows] = (await sequelize.query(
        `SELECT b.version FROM exam.blueprints b
         JOIN exam.exams e ON e.id = b.exam_id
         WHERE e.code = $1 ORDER BY b.version`,
        { bind: [`IT_${suffix}`] },
      )) as [Array<{ version: number }>, unknown];
      expect(rows.map((r) => r.version)).toEqual([1, 2]);
    });

    it('lista em páginas, com total e busca sem acento que trata % como texto', async () => {
      const id = randomUUID();
      await repository.submit({
        id,
        userId: submitterId,
        role: 'REVIEWER',
        proposal: proposal(2031),
        storageKey: `test/${id}.json`,
        byteSize: 10,
        checksum: randomUUID(),
      });
      const list = (search: string | null, offset = 0) =>
        repository.listForReview({
          userId: reviewerId,
          role: 'REVIEWER',
          status: 'REVIEW',
          search,
          limit: 1,
          offset,
        });

      const found = await list(`it_exam_${suffix.toLowerCase()} matematica`);
      expect(found.total).toBe(0);
      const byCode = await list(`it_exam_${suffix.toLowerCase()}`);
      expect(byCode.total).toBe(1);
      expect(byCode.items.map((item) => item.id)).toEqual([id]);
      expect((await list('matematica')).items.length).toBe(1);
      expect((await list('100%')).total).toBe(0);

      const all = await list(null);
      expect(all.items).toHaveLength(1);
      expect(all.total).toBeGreaterThanOrEqual(1);
      expect((await list(null, all.total)).items).toEqual([]);
    });

    it('reenviar o mesmo arquivo ainda em revisão devolve a proposta existente', async () => {
      const checksum = randomUUID();
      const send = (id: string) =>
        repository.submit({
          id,
          userId: submitterId,
          role: 'REVIEWER',
          proposal: proposal(2032),
          storageKey: `test/${id}.json`,
          byteSize: 10,
          checksum,
        });
      const first = randomUUID();
      await send(first);
      expect(await send(randomUUID())).toEqual({ id: first, status: 'REVIEW' });
      const [rows] = (await sequelize.query(
        `SELECT count(*)::int AS n FROM content.catalog_imports i
         JOIN content.sources s ON s.id = i.source_id WHERE s.checksum = $1`,
        { bind: [checksum] },
      )) as [Array<{ n: number }>, unknown];
      expect(rows[0]?.n).toBe(1);
    });
  },
);
