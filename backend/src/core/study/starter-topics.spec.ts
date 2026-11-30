import {
  MAX_STARTER_TOPICS,
  selectStarterTopics,
  type StarterTopicSources,
} from './starter-topics.js';

const topics = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-${i + 1}`,
    label: `${prefix} ${i + 1}`,
  }));

const sources: StarterTopicSources = {
  disciplines: {
    mat: { label: 'Matemática', topics: topics('mat', 3) },
    por: { label: 'Português', topics: topics('por', 3) },
    fis: { label: 'Física', topics: topics('fis', 3) },
    dir: { label: 'Direito', topics: topics('dir', 3) },
    calc: { label: 'Cálculo', topics: topics('calc', 3) },
    met: { label: 'Metodologia', topics: topics('met', 3) },
    seg: { label: 'Segurança', topics: topics('seg', 3) },
  },
  enemTopics: {
    'enem-regra': { disciplineId: 'mat', topicId: 'mat-2' },
    'enem-texto': { disciplineId: 'por', topicId: 'por-1' },
  },
  enemAreas: { natureza: ['fis'], linguagens: ['por'] },
  defaults: {
    school: ['mat', 'por'],
    concurso: ['por', 'dir'],
    courseAreas: {
      exatas: ['calc'],
      biologicas: ['fis'],
      humanas: ['met'],
      tecnico: ['seg'],
    },
    noCourse: ['met'],
  },
};

describe('selectStarterTopics', () => {
  it('ENEM: usa os assuntos marcados, já com a disciplina certa', () => {
    const result = selectStarterTopics(
      {
        goal: 'enem',
        enemSelections: {
          matematica: ['enem-regra'],
          linguagens: ['enem-texto'],
        },
      },
      sources,
    );
    expect(result.map((t) => [t.topic, t.discipline])).toEqual([
      ['mat 2', 'Matemática'],
      ['por 1', 'Português'],
    ]);
  });

  it('ENEM: área marcada sem assunto vira o primeiro assunto de cada disciplina da área', () => {
    const result = selectStarterTopics(
      { goal: 'enem', enemSelections: { natureza: [] } },
      sources,
    );
    expect(result.map((t) => t.id)).toEqual(['fis:fis-1']);
  });

  it('ENEM sem nada marcado cai nas disciplinas escolares', () => {
    const result = selectStarterTopics({ goal: 'enem' }, sources);
    expect(result.map((t) => t.id)).toEqual(['mat:mat-1', 'por:por-1']);
  });

  it('ignora assunto do ENEM desconhecido em vez de quebrar', () => {
    const result = selectStarterTopics(
      { goal: 'enem', enemSelections: { matematica: ['nao-existe'] } },
      sources,
    );
    expect(result).toEqual([]);
  });

  it('reforço: dois primeiros assuntos de cada disciplina escolhida', () => {
    const result = selectStarterTopics(
      { goal: 'reforco', subjects: ['fis'] },
      sources,
    );
    expect(result.map((t) => t.id)).toEqual(['fis:fis-1', 'fis:fis-2']);
  });

  it('concurso: disciplinas básicas de concurso', () => {
    const result = selectStarterTopics({ goal: 'concurso' }, sources);
    expect(result.map((t) => t.disciplineId)).toEqual(['por', 'dir']);
  });

  it('faculdade: disciplinas da área do curso; sem curso, as genéricas', () => {
    expect(
      selectStarterTopics(
        { goal: 'faculdade-pos', courseArea: 'exatas' },
        sources,
      ).map((t) => t.disciplineId),
    ).toEqual(['calc', 'calc']);
    expect(
      selectStarterTopics({ goal: 'faculdade-pos' }, sources).map(
        (t) => t.disciplineId,
      ),
    ).toEqual(['met', 'met']);
  });

  it('técnico sem curso usa a área técnica', () => {
    const result = selectStarterTopics({ goal: 'tecnico' }, sources);
    expect(result.every((t) => t.disciplineId === 'seg')).toBe(true);
  });

  it('remove repetidos e respeita o limite', () => {
    const many = selectStarterTopics(
      {
        goal: 'reforco',
        subjects: ['mat', 'por', 'fis', 'dir', 'calc', 'met', 'seg', 'mat'],
      },
      sources,
    );
    expect(many).toHaveLength(MAX_STARTER_TOPICS);
    expect(new Set(many.map((t) => t.id)).size).toBe(many.length);
  });

  it('curso com currículo próprio: um assunto de cada disciplina do curso', () => {
    const result = selectStarterTopics(
      { goal: 'tecnico', courseDisciplineIds: ['seg', 'por', 'mat'] },
      sources,
    );
    expect(result.map((t) => t.id)).toEqual([
      'seg:seg-1',
      'por:por-1',
      'mat:mat-1',
    ]);
  });

  it('disciplinas removidas não entram nos assuntos de início', () => {
    const result = selectStarterTopics(
      { goal: 'vestibular', excludedDisciplineIds: ['mat'] },
      sources,
    );
    expect(result.map((t) => t.disciplineId)).toEqual(['por']);
  });
});
