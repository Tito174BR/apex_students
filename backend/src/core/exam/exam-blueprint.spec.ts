import { ExamBlueprint } from './exam-blueprint.js';

describe('ExamBlueprint', () => {
  const blueprint = new ExamBlueprint({
    exam: 'ENEM',
    edition: 2026,
    officialSource: 'official-source-placeholder',
    allowedSubjects: ['Matemática', 'Linguagens'],
  });

  it('allows a subject declared by the current blueprint', () => {
    expect(blueprint.validateSubject(' matemática ').allowed).toBe(true);
  });

  it('does not infer exam scope from a global subject catalog', () => {
    expect(blueprint.validateSubject('Informática')).toEqual(
      expect.objectContaining({
        allowed: false,
        reason: 'SUBJECT_OUTSIDE_BLUEPRINT',
      }),
    );
  });
});
