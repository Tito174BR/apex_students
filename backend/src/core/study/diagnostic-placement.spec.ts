import {
  placeDiagnostic,
  type DiagnosticAnswer,
  type QuestionDifficulty,
} from './diagnostic-placement.js';

const answer = (
  difficulty: QuestionDifficulty,
  outcome: DiagnosticAnswer['outcome'],
  over: Partial<DiagnosticAnswer> = {},
): DiagnosticAnswer => ({
  difficulty,
  outcome,
  guessed: false,
  source: 'CLASSROOM_BANK',
  ...over,
});

describe('placeDiagnostic', () => {
  it('posiciona nas três faixas e respeita os limites 0,35 e 0,75', () => {
    expect(
      placeDiagnostic({
        kind: 'ANSWERED',
        answers: [answer(1, 'CORRECT'), answer(2, 'WRONG'), answer(3, 'WRONG')],
      }).entry,
    ).toBe('FOUNDATIONS');
    expect(
      placeDiagnostic({
        kind: 'ANSWERED',
        answers: [
          answer(1, 'CORRECT'),
          answer(2, 'CORRECT'),
          answer(3, 'WRONG'),
        ],
      }).entry,
    ).toBe('PARTIAL');
    expect(
      placeDiagnostic({
        kind: 'ANSWERED',
        answers: [
          answer(1, 'WRONG'),
          answer(2, 'CORRECT'),
          answer(3, 'CORRECT'),
        ],
      }).entry,
    ).toBe('ADVANCED');

    const at35 = placeDiagnostic({
      kind: 'ANSWERED',
      answers: [
        ...Array.from({ length: 7 }, () => answer(1, 'CORRECT')),
        ...Array.from({ length: 13 }, () => answer(1, 'WRONG')),
      ],
    });
    expect(at35.priorKnowledge).toBe(0.35);
    expect(at35.entry).toBe('PARTIAL');

    const at75 = placeDiagnostic({
      kind: 'ANSWERED',
      answers: [answer(3, 'CORRECT'), answer(3, 'CORRECT'), answer(2, 'WRONG')],
    });
    expect(at75.priorKnowledge).toBe(0.75);
    expect(at75.entry).toBe('ADVANCED');
  });

  it('ADVANCED exige acerto difícil sem chute', () => {
    const placement = placeDiagnostic({
      kind: 'ANSWERED',
      answers: [
        ...Array.from({ length: 9 }, () => answer(1, 'CORRECT')),
        answer(3, 'CORRECT', { guessed: true }),
      ],
    });
    expect(placement.priorKnowledge).toBeGreaterThanOrEqual(0.75);
    expect(placement.entry).toBe('PARTIAL');
  });

  it('acerto no chute vale zero e vira gap', () => {
    const concept = { id: 'c1', name: 'Frações' };
    const placement = placeDiagnostic({
      kind: 'ANSWERED',
      answers: [
        answer(3, 'CORRECT', { guessed: true, concept }),
        answer(1, 'CORRECT'),
        answer(1, 'CORRECT'),
      ],
    });
    expect(placement.priorKnowledge).toBe(0.4);
    expect(placement.gaps).toEqual([{ concept, reason: 'GUESSED' }]);
  });

  it('mantém o motivo mais grave e não deixa o mesmo conceito em known', () => {
    const concept = { id: 'c1', name: 'Frações' };
    const placement = placeDiagnostic({
      kind: 'ANSWERED',
      answers: [
        answer(1, 'CORRECT', { concept }),
        answer(1, 'CORRECT', { guessed: true, concept }),
        answer(1, 'DONT_KNOW', { concept }),
        answer(1, 'WRONG', { concept }),
      ],
    });
    expect(placement.gaps).toEqual([{ concept, reason: 'WRONG' }]);
    expect(placement.known).toEqual([]);
  });

  it('NEVER_SEEN usa evidência declarada e começa pelos fundamentos', () => {
    expect(placeDiagnostic({ kind: 'NEVER_SEEN' })).toMatchObject({
      entry: 'FOUNDATIONS',
      priorKnowledge: 0,
      evidence: 'DECLARED',
      reliability: 'LOW',
      gaps: [],
    });
  });

  it('fonte não revisada reduz a confiabilidade e rebaixa ADVANCED', () => {
    const normal = placeDiagnostic({
      kind: 'ANSWERED',
      answers: [
        answer(1, 'CORRECT'),
        answer(2, 'CORRECT'),
        answer(3, 'CORRECT'),
      ],
    });
    const low = placeDiagnostic({
      kind: 'ANSWERED',
      answers: [
        answer(1, 'CORRECT'),
        answer(2, 'CORRECT'),
        answer(3, 'CORRECT', { source: 'AI_UNREVIEWED' }),
      ],
    });
    expect(normal).toMatchObject({ reliability: 'NORMAL', entry: 'ADVANCED' });
    expect(low).toMatchObject({ reliability: 'LOW', entry: 'PARTIAL' });
    expect(low.reason).toContain('não revisadas');
  });

  it('rejeita combinações inválidas e menos de três respostas', () => {
    expect(() =>
      placeDiagnostic({
        kind: 'ANSWERED',
        answers: [answer(1, 'CORRECT'), answer(1, 'WRONG')],
      }),
    ).toThrow('at least 3');
    expect(() =>
      placeDiagnostic({
        kind: 'ANSWERED',
        answers: [
          answer(1, 'DONT_KNOW', { guessed: true }),
          answer(1, 'WRONG'),
          answer(1, 'CORRECT'),
        ],
      }),
    ).toThrow('DONT_KNOW');
    expect(() =>
      placeDiagnostic({
        kind: 'ANSWERED',
        answers: Array.from({ length: 51 }, () => answer(1, 'CORRECT')),
      }),
    ).toThrow('at most 50');
  });

  it('aceita respostas sem conceito sem criar gaps', () => {
    const placement = placeDiagnostic({
      kind: 'ANSWERED',
      answers: [answer(1, 'WRONG'), answer(2, 'CORRECT'), answer(3, 'CORRECT')],
    });
    expect(placement.gaps).toEqual([]);
    expect(placement.known).toEqual([]);
  });
});
