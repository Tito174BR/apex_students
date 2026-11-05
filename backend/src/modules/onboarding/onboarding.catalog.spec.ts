import {
  getConcursoGrades,
  getCourses,
  getEnemSubjects,
  getExamTargets,
} from './onboarding.catalog.js';

describe('onboarding catalog', () => {
  it('returns exam targets for a known goal', () => {
    const items = getExamTargets('vestibular');
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => item.id && item.label)).toBe(true);
  });

  it('não lista mais o ENEM como alvo de vestibular (ele virou objetivo próprio)', () => {
    const items = getExamTargets('vestibular');
    expect(items.some((item) => item.id === 'enem')).toBe(false);
  });

  it('returns an empty list for an unknown goal instead of throwing', () => {
    expect(getExamTargets('nao-existe')).toEqual([]);
  });

  it('returns all courses grouped by área when no level is given', () => {
    const items = getCourses();
    expect(items.length).toBeGreaterThan(0);
    expect(items.some((item) => item.group === 'Exatas')).toBe(true);
    expect(items.some((item) => item.group === 'Técnico')).toBe(true);
  });

  it('filtra cursos de nível superior sem misturar com técnico', () => {
    const items = getCourses('superior');
    expect(items.length).toBeGreaterThan(0);
    expect(items.some((item) => item.group === 'Técnico')).toBe(false);
  });

  it('filtra cursos técnicos sem misturar com superior', () => {
    const items = getCourses('tecnico');
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => item.group === 'Técnico')).toBe(true);
  });

  it('returns concurso grades grouped by esfera', () => {
    const items = getConcursoGrades();
    expect(items.length).toBeGreaterThan(0);
    expect(items.some((item) => item.group === 'Federal')).toBe(true);
  });

  it('returns ENEM subjects with nested topics', () => {
    const items = getEnemSubjects();
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((subject) => subject.topics.length > 0)).toBe(true);
    expect(items.some((subject) => subject.id === 'matematica')).toBe(true);
  });
});
