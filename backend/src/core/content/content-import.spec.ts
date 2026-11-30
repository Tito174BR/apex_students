import { describe, expect, it } from 'vitest';
import {
  IMPORT_DAILY_LIMIT,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_HEADINGS,
  ImportRuleError,
  assertCanStartImport,
  assertCanSuggest,
  assertSuggestionQuota,
  SUGGESTION_ACTIVE_LIMIT,
  effectiveImportStatus,
  headingsOf,
  importKindOf,
  markdownOutline,
  matchHeadings,
  selectionAfterErase,
  normalizeTitle,
  topicsToAdd,
  type CatalogTopicRef,
} from './content-import.js';

const plain = (text: string) => ({ text, level: null });

describe('importKindOf (BR-IMPORT-001)', () => {
  it('aceita md, markdown, docx e pdf até 5 MB', () => {
    expect(importKindOf('Ementa.PDF', 10)).toBe('pdf');
    expect(importKindOf('notas.markdown', 10)).toBe('md');
    expect(importKindOf('a.docx', IMPORT_MAX_BYTES)).toBe('docx');
  });

  it('recusa outro tipo, arquivo vazio ou grande demais', () => {
    expect(() => importKindOf('foto.png', 10)).toThrow(ImportRuleError);
    expect(() => importKindOf('pdf', 10)).toThrow('Envie um arquivo');
    expect(() => importKindOf('a.pdf', 0)).toThrow('5 MB');
    expect(() => importKindOf('a.pdf', IMPORT_MAX_BYTES + 1)).toThrow('5 MB');
  });
});

describe('assertCanStartImport (BR-IMPORT-002)', () => {
  it('bloqueia uma segunda importação em andamento', () => {
    expect(() =>
      assertCanStartImport({ inProgress: 1, startedToday: 0 }),
    ).toThrow(expect.objectContaining({ code: 'IMPORT_IN_PROGRESS' }));
  });

  it('bloqueia depois do teto diário e libera antes dele', () => {
    expect(() =>
      assertCanStartImport({ inProgress: 0, startedToday: IMPORT_DAILY_LIMIT }),
    ).toThrow(expect.objectContaining({ code: 'IMPORT_DAILY_LIMIT' }));
    expect(() =>
      assertCanStartImport({
        inProgress: 0,
        startedToday: IMPORT_DAILY_LIMIT - 1,
      }),
    ).not.toThrow();
  });
});

describe('assertCanSuggest (BR-IMPORT-006)', () => {
  it('só importação lida e com títulos', () => {
    expect(() =>
      assertCanSuggest({ status: 'ANALISADA', headings: 3 }),
    ).not.toThrow();
    expect(() =>
      assertCanSuggest({ status: 'APLICADA', headings: 1 }),
    ).not.toThrow();
    for (const status of ['RECEBIDA', 'LIDA', 'FALHOU'] as const) {
      expect(() => assertCanSuggest({ status, headings: 3 })).toThrow(
        ImportRuleError,
      );
    }
    expect(() =>
      assertCanSuggest({ status: 'ANALISADA', headings: 0 }),
    ).toThrow(ImportRuleError);
  });
});

describe('assertSuggestionQuota (BR-IMPORT-006)', () => {
  it('recusa a partir do teto de sugestões ativas por conta', () => {
    expect(() =>
      assertSuggestionQuota(SUGGESTION_ACTIVE_LIMIT - 1),
    ).not.toThrow();
    expect(() => assertSuggestionQuota(SUGGESTION_ACTIVE_LIMIT)).toThrow(
      expect.objectContaining({ code: 'IMPORT_SUGGESTION_LIMIT' }),
    );
  });
});

describe('effectiveImportStatus', () => {
  const now = new Date('2026-11-09T12:00:00Z');
  it('importação parada há mais de 2 minutos vira falha', () => {
    expect(effectiveImportStatus('LIDA', '2026-11-09T11:57:00Z', now)).toBe(
      'FALHOU',
    );
    expect(effectiveImportStatus('RECEBIDA', '2026-11-09T11:59:30Z', now)).toBe(
      'RECEBIDA',
    );
    expect(
      effectiveImportStatus('ANALISADA', '2026-11-01T00:00:00Z', now),
    ).toBe('ANALISADA');
  });
});

describe('headingsOf (BR-IMPORT-003)', () => {
  it('lê títulos do Markdown e ignora blocos de código', () => {
    const lines = markdownOutline(
      '# Matemática\ntexto corrido\n```\n# não é título\n```\n## 1.2 Funções do 1º grau ##',
    );
    expect(headingsOf(lines)).toEqual(['Matemática', 'Funções do 1º grau']);
  });

  it('acha capítulo, módulo e numeração em texto sem estrutura e tira o prefixo', () => {
    expect(
      headingsOf([
        plain('Capítulo 3 – Trigonometria'),
        plain('MÓDULO II: Geometria Plana'),
        plain('2.1 Equações do segundo grau'),
        plain('1. Este parágrafo termina com ponto.'),
        plain('Uma frase qualquer do texto'),
      ]),
    ).toEqual(['Trigonometria', 'Geometria Plana', 'Equações do segundo grau']);
  });

  it('descarta títulos com dado pessoal, repetidos, vazios ou longos demais', () => {
    expect(
      headingsOf([
        { text: 'Contato: aluno@exemplo.com', level: 1 },
        { text: 'CPF 123.456.789-09', level: 1 },
        { text: 'Veja https://site.com', level: 2 },
        { text: 'Funções', level: 1 },
        { text: 'FUNÇÕES', level: 2 },
        { text: 'Capítulo 4', level: 1 },
        { text: 'palavra '.repeat(20), level: 1 },
      ]),
    ).toEqual(['Funções']);
  });

  it('para no limite de títulos', () => {
    const lines = Array.from({ length: IMPORT_MAX_HEADINGS + 10 }, (_, i) => ({
      text: `Assunto ${i}`,
      level: 1,
    }));
    expect(headingsOf(lines)).toHaveLength(IMPORT_MAX_HEADINGS);
  });

  // Regressão (PDF real de plano de estudos): células de tabela como "12 h" viravam o assunto "h".
  it('número seguido de unidade ou de texto em minúscula não é título', () => {
    expect(
      headingsOf([
        plain('1. Visão geral'),
        plain('12 h'),
        plain('30 min'),
        plain('5 dias depois'),
        plain('20 q Específicos, 1h30'),
        plain('101 h (1º bloco de TI)'),
        plain('3. Recuperação ativa'),
      ]),
    ).toEqual(['Visão geral', 'Recuperação ativa']);
  });
});

describe('títulos genéricos de apostila (gasto de pesquisa e relatório de lacunas)', () => {
  // Trecho real do sumário de uma apostila: o mesmo molde se repete em cada procedimento.
  const apostila = [
    'Lavagem das mãos',
    'Finalidade',
    'Materiais',
    'Método',
    'Observações gerais',
    'Luvas',
    'Tipos',
    'Método para calçar as luvas',
    'Exercícios de fixação',
    'Verificação de pulso',
    'valor normal',
    'terminologias específicas',
    'Procedimento',
    'Indicações',
    'Objetivos',
    'Preparo do corpo pós morte',
  ];
  const catalog: CatalogTopicRef[] = [];

  it('molde repetido (Materiais, Método, Finalidade...) não vira assunto sem correspondência', () => {
    const { unmatched } = matchHeadings(
      headingsOf(apostila.map((text) => ({ text, level: 2 }))),
      catalog,
    );
    expect(unmatched).toEqual([
      'Lavagem das mãos',
      'Luvas',
      'Método para calçar as luvas',
      'Verificação de pulso',
      'Preparo do corpo pós morte',
    ]);
  });

  it('o mesmo título genérico ainda casa quando o catálogo o tem de verdade', () => {
    const { matched } = matchHeadings(
      ['Métodos'],
      [{ id: 't', name: 'Métodos', subject: 'Estatística', inObjective: true }],
    );
    expect(matched).toHaveLength(1);
  });
});

describe('normalizeTitle', () => {
  it('ignora acento, caixa, pontuação e palavras vazias', () => {
    expect(normalizeTitle('Introdução às Funções!')).toBe('funcoes');
    expect(normalizeTitle('Funções do 1º Grau')).toBe('funcoes 1 grau');
  });
});

describe('matchHeadings (BR-IMPORT-003)', () => {
  const catalog: CatalogTopicRef[] = [
    { id: 't1', name: 'Funções', subject: 'Matemática', inObjective: false },
    {
      id: 't2',
      name: 'Funções do 1º grau',
      subject: 'Matemática',
      inObjective: true,
    },
    {
      id: 't3',
      name: 'Trigonometria',
      subject: 'Matemática',
      inObjective: true,
    },
    { id: 't4', name: 'Ética', subject: 'Filosofia', inObjective: false },
  ];

  it('casa igual ou contido, prefere o do objetivo e o nome mais longo', () => {
    const result = matchHeadings(
      [
        'Funções do 1º grau: exercícios',
        'Introdução à trigonometria',
        'Ética',
        'Química orgânica',
      ],
      catalog,
    );
    expect(
      result.matched.map(({ heading, topicId }) => [heading, topicId]),
    ).toEqual([
      ['Funções do 1º grau: exercícios', 't2'],
      ['Introdução à trigonometria', 't3'],
      ['Ética', 't4'],
    ]);
    expect(result.unmatched).toEqual(['Química orgânica']);
  });

  it('não casa pedaço de palavra nem repete o mesmo assunto', () => {
    const result = matchHeadings(['Eticamente', 'Ética', 'ÉTICA'], catalog);
    expect(result.matched.map(({ topicId }) => topicId)).toEqual(['t4']);
    expect(result.unmatched).toEqual(['Eticamente']);
  });
});

describe('topicsToAdd (BR-IMPORT-004)', () => {
  it('só devolve assuntos do programa do objetivo, sem repetir', () => {
    const match = (topicId: string) => ({
      heading: topicId,
      topicId,
      topic: topicId,
      subject: 'x',
      inObjective: true,
    });
    expect(
      topicsToAdd([match('a'), match('b'), match('a')], ['a', 'c']),
    ).toEqual(['a']);
  });

  it('respeita o que o aluno desmarcou na confirmação', () => {
    const match = (topicId: string) => ({
      heading: topicId,
      topicId,
      topic: topicId,
      subject: 'x',
      inObjective: true,
    });
    const matched = [match('a'), match('b')];
    expect(topicsToAdd(matched, ['a', 'b'], ['b'])).toEqual(['b']);
    expect(topicsToAdd(matched, ['a', 'b'], ['z'])).toEqual([]);
    expect(topicsToAdd(matched, ['a', 'b'])).toEqual(['a', 'b']);
  });
});

describe('selectionAfterErase (BR-IMPORT-007)', () => {
  it('tira só o que a importação somou e outra não somou', () => {
    expect(
      selectionAfterErase(['a', 'b', 'c', 'd'], ['b', 'c'], ['c']),
    ).toEqual(['a', 'c', 'd']);
  });
  it('sem nada somado, a seleção fica igual', () => {
    expect(selectionAfterErase(['a'], [], [])).toEqual(['a']);
  });
});
