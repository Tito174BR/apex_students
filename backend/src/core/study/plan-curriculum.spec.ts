import { buildCurriculum, planDisciplineIds } from './plan-curriculum.js';
import type { StarterTopicSources } from './starter-topics.js';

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

describe('buildCurriculum', () => {
  it('curso técnico: todas as disciplinas do curso, com todos os assuntos', () => {
    const curriculum = buildCurriculum(
      { goal: 'tecnico', courseDisciplineIds: ['seg', 'por', 'mat'] },
      sources,
    );
    expect(curriculum.units.map((u) => u.disciplineId)).toEqual([
      'seg',
      'por',
      'mat',
    ]);
    expect(curriculum.units[0]!.topics.map((t) => t.id)).toEqual([
      'seg:seg-1',
      'seg:seg-2',
      'seg:seg-3',
    ]);
    expect(curriculum.excluded).toEqual([]);
  });

  it('ENEM cobre todas as áreas, começando pelas disciplinas escolhidas', () => {
    const curriculum = buildCurriculum(
      { goal: 'enem', enemSelections: { linguagens: ['enem-texto'] } },
      sources,
    );
    expect(curriculum.units.map((u) => u.disciplineId)).toEqual(['por', 'fis']);
  });

  it('remove disciplinas e as devolve pra restaurar, na ordem do plano', () => {
    const curriculum = buildCurriculum(
      {
        goal: 'tecnico',
        courseDisciplineIds: ['seg', 'por', 'mat'],
        excludedDisciplineIds: ['mat', 'seg', 'inexistente'],
      },
      sources,
    );
    expect(curriculum.units.map((u) => u.disciplineId)).toEqual(['por']);
    expect(curriculum.excluded).toEqual([
      { disciplineId: 'seg', discipline: 'Segurança' },
      { disciplineId: 'mat', discipline: 'Matemática' },
    ]);
  });

  it('não deixa remover todas as disciplinas', () => {
    expect(() =>
      buildCurriculum(
        { goal: 'concurso', excludedDisciplineIds: ['por', 'dir'] },
        sources,
      ),
    ).toThrow('at least one discipline');
  });

  it('faculdade sem currículo próprio usa as disciplinas da área', () => {
    expect(
      planDisciplineIds(
        { goal: 'faculdade-pos', courseArea: 'exatas' },
        sources,
      ),
    ).toEqual(['calc']);
    expect(planDisciplineIds({ goal: 'faculdade-pos' }, sources)).toEqual([
      'met',
    ]);
  });
});
