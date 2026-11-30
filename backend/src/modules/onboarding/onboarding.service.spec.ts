import { describe, expect, it } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type {
  OnboardingCatalogRepository,
  PublishedProgram,
} from '../../core/ports/onboarding-catalog-repository.js';
import { OnboardingController } from './onboarding.controller.js';
import {
  CatalogUnavailableError,
  OnboardingService,
} from './onboarding.service.js';

const sharedTopicId = '00000000-0000-4000-8000-000000000101';
const programs: PublishedProgram[] = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    code: 'ENEM_2026',
    name: 'ENEM 2026',
    goal: 'enem',
    level: null,
    group: 'Nacional',
    area: null,
    isDefault: true,
    subjects: [
      {
        id: '00000000-0000-4000-8000-000000000011',
        code: 'MAT',
        name: 'Matemática',
        order: 0,
        topics: [
          {
            id: sharedTopicId,
            code: 'ALG',
            name: 'Álgebra',
            order: 0,
          },
        ],
      },
    ],
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    code: 'TEC_INFO',
    name: 'Técnico em Informática',
    goal: 'tecnico',
    level: 'tecnico',
    group: 'Tecnologia',
    area: 'tecnico',
    isDefault: true,
    subjects: [
      {
        id: '00000000-0000-4000-8000-000000000011',
        code: 'MAT',
        name: 'Matemática',
        order: 0,
        topics: [
          {
            id: sharedTopicId,
            code: 'ALG',
            name: 'Álgebra',
            order: 0,
          },
        ],
      },
    ],
  },
];

const repository: OnboardingCatalogRepository = {
  loadPublishedCatalog: async () => programs,
};

const planInput = {
  goal: 'tecnico' as const,
  focusId: 'TEC_INFO',
  subjects: [],
  subjectTopics: {},
  excludedDisciplineIds: [],
};

describe('governed onboarding catalog', () => {
  it('returns only repository-backed programs and their published topics', async () => {
    const service = new OnboardingService(repository);
    await expect(service.courses('tecnico')).resolves.toEqual([
      {
        id: 'TEC_INFO',
        label: 'Técnico em Informática',
        group: 'Tecnologia',
      },
    ]);
    await expect(service.enemSubjects()).resolves.toMatchObject([
      { id: 'mat', label: 'Matemática' },
    ]);
    await expect(service.starterTopics(planInput)).resolves.toMatchObject([
      {
        id: `mat:${sharedTopicId}`,
        topic: 'Álgebra',
        discipline: 'Matemática',
      },
    ]);
  });

  it('programa parcial e assunto possível chegam ao seletor e ao currículo (BR-CONTENT-011/012)', async () => {
    const possibleId = '00000000-0000-4000-8000-000000000201';
    const concurso: PublishedProgram = {
      id: '00000000-0000-4000-8000-000000000003',
      code: 'CONCURSO_BB',
      name: 'Banco do Brasil',
      goal: 'concurso',
      level: null,
      group: 'Nacional',
      area: null,
      isDefault: false,
      partial: true,
      subjects: [
        {
          id: '00000000-0000-4000-8000-000000000021',
          code: 'BB_ATUALIDADES',
          name: 'Atualidades do Mercado Financeiro',
          order: 0,
          topics: [
            {
              id: possibleId,
              code: 'BB_PIX',
              name: 'Pix Automático',
              order: 0,
              possible: true,
            },
          ],
        },
      ],
    };
    const service = new OnboardingService({
      loadPublishedCatalog: async () => [...programs, concurso],
    });
    await expect(service.concursoGrades()).resolves.toEqual([
      {
        id: 'CONCURSO_BB',
        label: 'Banco do Brasil',
        group: 'Nacional',
        partial: true,
      },
    ]);
    const curriculum = await service.curriculum({
      ...planInput,
      goal: 'concurso',
      focusId: 'CONCURSO_BB',
    });
    expect(curriculum.units[0]?.topics).toEqual([
      expect.objectContaining({
        id: `bb_atualidades:${possibleId}`,
        possible: true,
      }),
    ]);
    // Programa completo não ganha a marca.
    await expect(service.courses('tecnico')).resolves.toEqual([
      expect.not.objectContaining({ partial: expect.anything() }),
    ]);
  });

  it('does not invent a curriculum when no approved catalog exists', async () => {
    const service = new OnboardingService(null);
    await expect(service.courses('tecnico')).resolves.toEqual([]);
    await expect(service.curriculum(planInput)).rejects.toBeInstanceOf(
      CatalogUnavailableError,
    );
  });

  it('validates focus against published programs and uses account plan', async () => {
    const service = new OnboardingService(repository);
    await expect(
      service.validateObjective({
        existing: [planInput],
        candidate: { goal: 'tecnico', focusId: 'UNKNOWN' },
        plan: 'apex',
      }),
    ).resolves.toMatchObject({ ok: false, reason: 'UNKNOWN_FOCUS' });
    // Regressão: "Aprender por conta própria" usa o foco reservado, que não é do catálogo.
    for (const goal of ['livre', 'reforco'] as const) {
      await expect(
        service.validateObjective({
          existing: [],
          candidate: { goal, focusId: 'conteudo-pessoal' },
          plan: 'free',
        }),
      ).resolves.toEqual({ ok: true });
    }
    await expect(
      service.validateObjective({
        existing: [],
        candidate: { goal: 'tecnico', focusId: 'conteudo-pessoal' },
        plan: 'apex',
      }),
    ).resolves.toMatchObject({ ok: false, reason: 'UNKNOWN_FOCUS' });

    const controller = new OnboardingController(service);
    const account = { plan: 'free' } as AuthAccount;
    await expect(
      controller.validateObjective(account, {
        existing: [
          { goal: 'tecnico', focusId: 'TEC_INFO' },
          { goal: 'enem', focusId: null },
        ],
        candidate: { goal: 'livre', focusId: null },
      }),
    ).resolves.toMatchObject({ ok: false, reason: 'LIMIT_REACHED' });
  });

  it('finds shared topics by persisted topic id', async () => {
    const service = new OnboardingService(repository);
    await expect(
      service.sharedTopics([
        { id: 'a', ...planInput },
        {
          id: 'b',
          goal: 'enem',
          focusId: null,
          subjects: [],
          subjectTopics: {},
          excludedDisciplineIds: [],
        },
      ]),
    ).resolves.toMatchObject({
      shared: [
        {
          topicId: `mat:${sharedTopicId}`,
          objectiveIds: ['a', 'b'],
        },
      ],
    });
  });
});
