import {
  applySessionOutcome,
  isReviewDue,
  type SessionOutcome,
} from './topic-progress.js';

const day = '2026-10-09T12:00:00.000Z';
const outcome = (over: Partial<SessionOutcome> = {}): SessionOutcome => ({
  topicId: 'matematica:regra-de-tres',
  completedAt: day,
  correct: 8,
  total: 10,
  confidence: 3,
  ...over,
});

describe('applySessionOutcome', () => {
  it('primeira sessão: aprendendo, R1 no dia seguinte', () => {
    const progress = applySessionOutcome(null, outcome());
    expect(progress.status).toBe('LEARNING');
    expect(progress.sessions).toBe(1);
    expect(progress.reviewStage).toBe(1);
    // 0.7*0.8 + 0.3*0.7 = 0.77 → *0.85
    expect(progress.mastery).toBe(0.65);
    expect(progress.nextReviewAt).toBe('2026-10-10T12:00:00.000Z');
  });

  it('boas sessões seguidas avançam a revisão até dominar', () => {
    let progress = applySessionOutcome(
      null,
      outcome({ correct: 10, confidence: 4 }),
    );
    for (let i = 0; i < 4; i += 1) {
      progress = applySessionOutcome(
        progress,
        outcome({ correct: 10, confidence: 4 }),
      );
    }
    expect(progress.reviewStage).toBe(4);
    expect(progress.status).toBe('MASTERED');
    expect(progress.nextReviewAt).toBe('2026-10-30T12:00:00.000Z');
  });

  it('nota abaixo de 60% recomeça a revisão em R1', () => {
    const first = applySessionOutcome(null, outcome());
    const second = applySessionOutcome(first, outcome());
    expect(second.reviewStage).toBe(2);
    const failed = applySessionOutcome(second, outcome({ correct: 3 }));
    expect(failed.reviewStage).toBe(1);
  });

  it('acerto no chute não conta como domínio e pode reiniciar em R1', () => {
    const sure = applySessionOutcome(null, outcome({ correct: 8, guessed: 0 }));
    const guessed = applySessionOutcome(
      null,
      outcome({ correct: 8, guessed: 3 }),
    );
    expect(guessed.mastery).toBeLessThan(sure.mastery);

    const first = applySessionOutcome(
      null,
      outcome({ correct: 10, guessed: 0 }),
    );
    const second = applySessionOutcome(
      first,
      outcome({ correct: 10, guessed: 0 }),
    );
    const allGuessed = applySessionOutcome(
      second,
      outcome({ correct: 10, guessed: 10 }),
    );
    expect(allGuessed.reviewStage).toBe(1);
  });

  it('guessed ausente equivale a zero e guessed maior que correct é inválido', () => {
    expect(applySessionOutcome(null, outcome())).toEqual(
      applySessionOutcome(null, outcome({ guessed: 0 })),
    );
    expect(() =>
      applySessionOutcome(null, outcome({ correct: 4, guessed: 5 })),
    ).toThrow('guessed');
  });

  it('sem questões, a confiança sozinha tem teto', () => {
    const progress = applySessionOutcome(
      null,
      outcome({ correct: 0, total: 0, confidence: 4 }),
    );
    expect(progress.mastery).toBeLessThan(0.65);
  });

  it('valida o resultado da sessão', () => {
    expect(() => applySessionOutcome(null, outcome({ correct: 11 }))).toThrow(
      'correct',
    );
    expect(() =>
      applySessionOutcome(null, outcome({ completedAt: 'ontem' })),
    ).toThrow('completedAt');
    expect(() =>
      applySessionOutcome(
        null,
        outcome({ confidence: 5 as SessionOutcome['confidence'] }),
      ),
    ).toThrow('confidence');
  });

  it('não mistura progresso de assuntos diferentes', () => {
    const progress = applySessionOutcome(null, outcome());
    expect(() =>
      applySessionOutcome(progress, outcome({ topicId: 'outro:assunto' })),
    ).toThrow('topicId');
  });

  it('revisão vence na data marcada', () => {
    const progress = applySessionOutcome(null, outcome());
    expect(isReviewDue(progress, day)).toBe(false);
    expect(isReviewDue(progress, '2026-10-10T12:00:00.000Z')).toBe(true);
  });
});
