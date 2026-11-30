import { describe, expect, it } from 'vitest';
import {
  canSubmitCatalogResearch,
  validateCatalogImport,
  validateCatalogReview,
  validateCatalogReviewQuery,
} from './catalog-import.js';

const valid = {
  provenance: 'HUMAN_RESEARCH',
  researcher: 'Paulo',
  source: {
    url: 'https://example.edu/programa',
    title: 'Programa publicado',
    authority: 'INSTITUTIONAL',
  },
  program: {
    code: 'base_livre',
    name: 'Base livre',
    goal: 'livre',
    isDefault: true,
  },
  subjects: [
    {
      code: 'mat',
      name: 'Matemática',
      topics: [{ code: 'alg', name: 'Álgebra' }],
    },
  ],
};

describe('catalog import governance', () => {
  it('normalizes human-researched catalog proposals', () => {
    expect(validateCatalogImport(valid).subjects[0]?.code).toBe('MAT');
  });

  it('marca programa parcial e assunto possível; o padrão é completo (BR-CONTENT-011/012)', () => {
    expect(validateCatalogImport(valid).program.coverage).toBe('COMPLETE');
    const proposal = validateCatalogImport({
      ...valid,
      program: { ...valid.program, goal: 'concurso', coverage: 'PARTIAL' },
      subjects: [
        {
          ...valid.subjects[0],
          topics: [
            { code: 'alg', name: 'Álgebra' },
            { code: 'pix', name: 'Pix Automático', possible: true },
          ],
        },
      ],
    });
    expect(proposal.program.coverage).toBe('PARTIAL');
    expect(proposal.subjects[0]?.topics.map((t) => t.possible)).toEqual([
      undefined,
      true,
    ]);
  });

  it('recusa cobertura inválida, possible diferente de true e parcial/possível em prova', () => {
    expect(() =>
      validateCatalogImport({
        ...valid,
        program: { ...valid.program, coverage: 'HALF' },
      }),
    ).toThrow();
    expect(() =>
      validateCatalogImport({
        ...valid,
        subjects: [
          {
            ...valid.subjects[0],
            topics: [{ code: 'a', name: 'A', possible: 'sim' }],
          },
        ],
      }),
    ).toThrow('possible');
    const enem = {
      ...valid,
      source: { ...valid.source, authority: 'OFFICIAL' },
      program: {
        ...valid.program,
        goal: 'enem',
        examBlueprintId: '00000000-0000-4000-8000-000000000001',
      },
    };
    expect(() =>
      validateCatalogImport({
        ...enem,
        program: { ...enem.program, coverage: 'PARTIAL' },
      }),
    ).toThrow('partial');
    expect(() =>
      validateCatalogImport({
        ...enem,
        subjects: [
          {
            ...valid.subjects[0],
            topics: [{ code: 'a', name: 'A', possible: true }],
          },
        ],
      }),
    ).toThrow('possible');
  });

  it('rejects unknown provenance', () => {
    expect(() =>
      validateCatalogImport({ ...valid, provenance: 'LLM_GENERATED' }),
    ).toThrow('research provenance');
  });

  it('keeps AI research provenance but never with an OFFICIAL source', () => {
    const ai = { ...valid, provenance: 'AI_RESEARCH' };
    expect(
      validateCatalogImport({
        ...ai,
        source: { ...valid.source, authority: 'UNKNOWN' },
      }).provenance,
    ).toBe('AI_RESEARCH');
    expect(() =>
      validateCatalogImport({
        ...ai,
        source: { ...valid.source, authority: 'OFFICIAL' },
      }),
    ).toThrow('OFFICIAL');
  });

  it('requires an Exam Blueprint for exam-specific scope', () => {
    expect(() =>
      validateCatalogImport({
        ...valid,
        program: { ...valid.program, goal: 'enem' },
      }),
    ).toThrow('Exam Blueprint');
  });

  it('accepts a new Exam Blueprint only from an OFFICIAL source', () => {
    const enem = {
      ...valid,
      source: { ...valid.source, authority: 'OFFICIAL' },
      program: {
        ...valid.program,
        goal: 'enem',
        examBlueprint: {
          examCode: 'enem',
          examName: 'Exame Nacional do Ensino Médio',
          edition: 2026,
          validFrom: '2026-01-01',
        },
      },
    };
    expect(validateCatalogImport(enem).program.examBlueprint).toEqual({
      examCode: 'ENEM',
      examName: 'Exame Nacional do Ensino Médio',
      edition: 2026,
      validFrom: '2026-01-01',
    });
    expect(() =>
      validateCatalogImport({
        ...enem,
        source: { ...valid.source, authority: 'EDITORIAL' },
      }),
    ).toThrow('OFFICIAL');
    expect(() =>
      validateCatalogImport({
        ...enem,
        program: {
          ...enem.program,
          examBlueprintId: '00000000-0000-4000-8000-000000000000',
        },
      }),
    ).toThrow('either');
    expect(() =>
      validateCatalogImport({
        ...enem,
        program: {
          ...enem.program,
          examBlueprint: {
            ...enem.program.examBlueprint,
            validFrom: '2026-02-30',
          },
        },
      }),
    ).toThrow('validFrom');
    expect(() =>
      validateCatalogImport({
        ...enem,
        program: {
          ...enem.program,
          examBlueprint: {
            ...enem.program.examBlueprint,
            validUntil: '2025-12-31',
          },
        },
      }),
    ).toThrow('inverted');
    expect(() =>
      validateCatalogImport({
        ...valid,
        source: enem.source,
        program: {
          ...valid.program,
          examBlueprint: enem.program.examBlueprint,
        },
      }),
    ).toThrow('only valid for exam programs');
  });

  it('allows only review authorities to submit research', () => {
    expect(canSubmitCatalogResearch('STUDENT')).toBe(false);
    expect(canSubmitCatalogResearch('REVIEWER')).toBe(true);
    expect(canSubmitCatalogResearch('ADMIN')).toBe(true);
  });

  it('requires an independent reviewer, except for administrators', () => {
    expect(() =>
      validateCatalogReview({
        actorRole: 'REVIEWER',
        actorId: 'same',
        submittedBy: 'same',
        decision: 'APPROVED',
        notes: 'Conferido com a fonte.',
      }),
    ).toThrow('own catalog import');
    expect(
      validateCatalogReview({
        actorRole: 'ADMIN',
        actorId: 'same',
        submittedBy: 'same',
        decision: 'APPROVED',
        notes: 'Conferido com a fonte.',
      }).decision,
    ).toBe('APPROVED');
  });
});

describe('catalog review query', () => {
  it('usa REVIEW e página 1 por padrão e dobra a busca sem acento', () => {
    expect(validateCatalogReviewQuery({})).toEqual({
      status: 'REVIEW',
      page: 1,
      search: null,
    });
    expect(
      validateCatalogReviewQuery({
        status: 'APPROVED',
        page: '3',
        search: '  FÍSICA Química ',
      }),
    ).toEqual({ status: 'APPROVED', page: 3, search: 'fisica quimica' });
  });

  it('rejeita status, página e busca inválidos', () => {
    expect(() => validateCatalogReviewQuery({ status: 'DRAFT' })).toThrow(
      'status',
    );
    for (const page of ['0', '-1', '1.5', 'abc', '10001']) {
      expect(() => validateCatalogReviewQuery({ page })).toThrow('page');
    }
    expect(() => validateCatalogReviewQuery({ search: ['a'] })).toThrow(
      'search',
    );
    expect(() =>
      validateCatalogReviewQuery({ search: 'a'.repeat(101) }),
    ).toThrow('too long');
  });
});
