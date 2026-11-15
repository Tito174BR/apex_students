import {
  allowedMisconceptionSources,
  confirmedMisconception,
} from './misconception.js';

describe('misconception', () => {
  it('normalizes only a valid student-confirmed hypothesis', () => {
    expect(
      confirmedMisconception({
        conceptId: 'concept-1',
        description: '  Confunde numerador com denominador.  ',
        confidence: 0.72,
      }),
    ).toEqual({
      conceptId: 'concept-1',
      description: 'Confunde numerador com denominador.',
      confidence: 0.72,
    });
    expect(() =>
      confirmedMisconception({
        conceptId: 'concept-1',
        description: 'curta',
        confidence: 0.72,
      }),
    ).toThrow('description');
  });

  it('allows weakening and resolution without reopening implicitly', () => {
    expect(allowedMisconceptionSources('WEAKENING')).toEqual(['CONFIRMED']);
    expect(allowedMisconceptionSources('RESOLVED')).toEqual([
      'CONFIRMED',
      'WEAKENING',
    ]);
  });
});
