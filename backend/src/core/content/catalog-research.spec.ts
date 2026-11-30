import { describe, expect, it } from 'vitest';
import {
  RESEARCH_PART_CHARS,
  buildResearchProposal,
  mergeSubjects,
  parseResearchReply,
  pickResearchSource,
  researchDepth,
  researchSearchQueries,
  syllabusParts,
  validateCatalogResearchBatch,
  validateCatalogResearchRequest,
} from './catalog-research.js';

const t = (name: string, subtopics: string[] = []) => ({ name, subtopics });

const request = validateCatalogResearchRequest({
  query: 'Técnico Judiciário TJ-PA',
  goal: 'concurso',
});

describe('catalog research (BR-CONTENT-013)', () => {
  it('aceita só objetivos sem Exam Blueprint e link https público', () => {
    expect(request).toEqual({
      query: 'Técnico Judiciário TJ-PA',
      goal: 'concurso',
      url: null,
    });
    expect(() =>
      validateCatalogResearchRequest({ query: 'ENEM 2027', goal: 'enem' }),
    ).toThrow('objetivo');
    expect(() =>
      validateCatalogResearchRequest({ query: 'x', goal: 'concurso' }),
    ).toThrow('nome');
    expect(() =>
      validateCatalogResearchRequest({
        query: 'TJ-PA',
        goal: 'concurso',
        url: 'http://localhost/edital.pdf',
      }),
    ).toThrow();
  });

  it('lê o JSON da IA, ignora texto em volta e une matérias repetidas', () => {
    const reply = `Aqui está:\n{"fonte":"https://banca.org/edital","titulo":"Edital 1",
      "materias":[{"nome":"Língua Portuguesa","topicos":["Crase","Regência"]},
      {"nome":"lingua portuguesa","topicos":["crase","Concordância"]},{"nome":"","topicos":["x"]}]}\nfim`;
    expect(parseResearchReply(reply)).toEqual({
      source: 'https://banca.org/edital',
      title: 'Edital 1',
      subjects: [
        {
          name: 'Língua Portuguesa',
          topics: [t('Crase'), t('Regência'), t('Concordância')],
        },
      ],
    });
    expect(parseResearchReply('sem json').subjects).toEqual([]);
  });

  it('lê subtópicos e une os do mesmo tópico vindos de partes diferentes', () => {
    const first = parseResearchReply(
      JSON.stringify({
        materias: [
          {
            nome: 'Direito Constitucional',
            topicos: [
              {
                nome: 'Direitos fundamentais',
                subtopicos: ['Direitos individuais', 'Remédios'],
              },
            ],
          },
        ],
      }),
    ).subjects;
    const second = parseResearchReply(
      JSON.stringify({
        materias: [
          {
            nome: 'direito constitucional',
            topicos: [
              {
                nome: 'direitos fundamentais',
                subtopicos: ['remédios', 'Direitos sociais'],
              },
            ],
          },
        ],
      }),
    ).subjects;
    const merged = mergeSubjects([first, second]);
    expect(merged).toEqual([
      {
        name: 'Direito Constitucional',
        topics: [
          t('Direitos fundamentais', [
            'Direitos individuais',
            'Remédios',
            'Direitos sociais',
          ]),
        ],
      },
    ]);
    expect(researchDepth(merged)).toBe(4);
  });

  it('lote: um pedido por item, sem repetidos, de 1 a 20 itens', () => {
    expect(
      validateCatalogResearchBatch({
        queries: ['Matemática', ' matematica ', '', 'Física'],
        goal: 'livre',
      }).map((r) => r.query),
    ).toEqual(['Matemática', 'Física']);
    expect(() =>
      validateCatalogResearchBatch({ queries: [], goal: 'livre' }),
    ).toThrow('1 a 20');
    expect(() =>
      validateCatalogResearchBatch({
        queries: Array.from({ length: 21 }, (_, i) => `Matéria ${i}`),
        goal: 'livre',
      }),
    ).toThrow('1 a 20');
    expect(() =>
      validateCatalogResearchBatch({ queries: ['x'], goal: 'livre' }),
    ).toThrow('nome');
    expect(() =>
      validateCatalogResearchBatch({ queries: ['ENEM'], goal: 'enem' }),
    ).toThrow('objetivo');
  });

  it('busca com vários termos, conforme o objetivo', () => {
    expect(researchSearchQueries(request)).toHaveLength(3);
    expect(researchSearchQueries(request)[0]).toBe(
      'Técnico Judiciário TJ-PA edital conteúdo programático',
    );
    const curso = validateCatalogResearchRequest({
      query: 'Enfermagem IFPA',
      goal: 'tecnico',
    });
    expect(researchSearchQueries(curso).join(' ')).toContain(
      'matriz curricular',
    );
  });

  it('só aceita fonte que a busca visitou ou que o admin indicou', () => {
    const visited = [{ url: 'https://banca.org/edital', title: 'Edital' }];
    expect(
      pickResearchSource({
        claimed: 'https://banca.org/edital/',
        requested: null,
        visited,
      }),
    ).toEqual(visited[0]);
    expect(
      pickResearchSource({
        claimed: 'https://inventada.org/x',
        requested: null,
        visited,
      }),
    ).toEqual(visited[0]);
    expect(
      pickResearchSource({
        claimed: 'https://inventada.org/x',
        requested: 'https://tj.pa.gov.br/edital',
        visited: [],
      }),
    ).toEqual({ url: 'https://tj.pa.gov.br/edital', title: '' });
    expect(
      pickResearchSource({
        claimed: null,
        requested: null,
        visited: [{ url: 'http://127.0.0.1/x', title: '' }],
      }),
    ).toBeNull();
  });

  it('monta proposta AI_RESEARCH com fonte UNKNOWN e códigos únicos', () => {
    const proposal = buildResearchProposal({
      request,
      source: { url: 'https://banca.org/edital', title: '' },
      subjects: mergeSubjects([
        [
          {
            name: 'Direito Penal',
            topics: [t('Crimes contra a pessoa', ['Homicídio', 'homicidio'])],
          },
          { name: 'Direito-Penal!', topics: [t('Penas')] },
          { name: 'Sem tópicos', topics: [] },
        ],
      ]),
    });
    expect(proposal.provenance).toBe('AI_RESEARCH');
    expect(proposal.source.authority).toBe('UNKNOWN');
    expect(proposal.program).toMatchObject({
      code: 'TECNICO_JUDICIARIO_TJ_PA',
      goal: 'concurso',
      isDefault: false,
    });
    expect(proposal.subjects.map((s) => s.code)).toEqual([
      'DIREITO_PENAL',
      'DIREITO_PENAL_2',
    ]);
    // Subtópico vira conceito do tópico (repetido sem acento sai).
    expect(proposal.subjects[0]?.topics[0]?.concepts).toEqual([
      { code: 'HOMICIDIO', name: 'Homicídio' },
    ]);
    expect(proposal.subjects[1]?.topics[0]?.concepts).toEqual([]);
  });

  it('curso técnico ganha nível técnico; sem conteúdo, falha', () => {
    const tecnico = validateCatalogResearchRequest({
      query: 'Técnico em Enfermagem IFPA',
      goal: 'tecnico',
    });
    expect(
      buildResearchProposal({
        request: tecnico,
        source: { url: 'https://ifpa.edu.br/ppc', title: 'PPC' },
        subjects: [{ name: 'Anatomia', topics: [t('Sistema ósseo')] }],
      }).program.level,
    ).toBe('tecnico');
    expect(() =>
      buildResearchProposal({
        request,
        source: { url: 'https://banca.org/edital', title: '' },
        subjects: [],
      }),
    ).toThrow('conteúdo programático');
  });

  it('corta o edital a partir do conteúdo programático, em partes no teto', () => {
    const lines = [
      'DAS INSCRIÇÕES',
      'taxa de inscrição',
      'ANEXO II - CONTEÚDO PROGRAMÁTICO',
      ...Array.from({ length: 4_000 }, (_, i) => `Tópico ${i} de estudo`),
    ];
    const parts = syllabusParts(lines);
    expect(parts[0]?.startsWith('ANEXO II')).toBe(true);
    expect(parts.join('\n')).not.toContain('taxa de inscrição');
    expect(parts.every((p) => p.length <= RESEARCH_PART_CHARS)).toBe(true);
  });
});
