import { summarizeProgress, type SessionRecord } from './progress-summary.js';

const record = (
  completedAt: string,
  over: Partial<SessionRecord> = {},
): SessionRecord => ({
  topicId: 'mat:a',
  disciplineId: 'mat',
  discipline: 'Matemática',
  completedAt,
  minutes: 30,
  correct: 4,
  total: 5,
  ...over,
});

const base = {
  progress: [],
  now: '2026-10-10T15:00:00.000Z',
  timezoneOffsetMinutes: -180,
};

describe('summarizeProgress', () => {
  it('soma tempo, sessões e acerto', () => {
    const summary = summarizeProgress({
      ...base,
      history: [
        record('2026-10-10T12:00:00.000Z'),
        record('2026-10-09T12:00:00.000Z', {
          correct: 1,
          total: 5,
          minutes: 15,
        }),
      ],
    });
    expect(summary.totalMinutes).toBe(45);
    expect(summary.sessions).toBe(2);
    expect(summary.questions).toBe(10);
    expect(summary.accuracy).toBe(0.5);
  });

  it('sem questões o acerto é nulo', () => {
    const summary = summarizeProgress({
      ...base,
      history: [record('2026-10-10T12:00:00.000Z', { correct: 0, total: 0 })],
    });
    expect(summary.accuracy).toBeNull();
  });

  it('exclui acertos no chute da taxa de acerto', () => {
    const summary = summarizeProgress({
      ...base,
      history: [
        record('2026-10-10T12:00:00.000Z', {
          correct: 4,
          guessed: 2,
          total: 5,
        }),
      ],
    });
    expect(summary.questions).toBe(5);
    expect(summary.accuracy).toBe(0.4);
  });

  it('agrupa pelo dia local do estudante', () => {
    // 01:00 UTC do dia 10 ainda é dia 9 em Brasília.
    const summary = summarizeProgress({
      ...base,
      history: [record('2026-10-10T01:00:00.000Z')],
      days: 3,
    });
    expect(summary.daily.map((d) => [d.date, d.minutes])).toEqual([
      ['2026-10-08', 0],
      ['2026-10-09', 30],
      ['2026-10-10', 0],
    ]);
  });

  it('sequência atual conta até ontem se hoje ainda não teve estudo', () => {
    const summary = summarizeProgress({
      ...base,
      history: [
        record('2026-10-09T12:00:00.000Z'),
        record('2026-10-08T12:00:00.000Z'),
        record('2026-10-05T12:00:00.000Z'),
        record('2026-10-04T12:00:00.000Z'),
        record('2026-10-03T12:00:00.000Z'),
      ],
    });
    expect(summary.currentStreak).toBe(2);
    expect(summary.bestStreak).toBe(3);
    expect(summary.activeDays).toBe(5);
  });

  it('sequência zera depois de um dia inteiro sem estudo', () => {
    const summary = summarizeProgress({
      ...base,
      history: [record('2026-10-07T12:00:00.000Z')],
    });
    expect(summary.currentStreak).toBe(0);
  });

  it('domínio por disciplina considera só assuntos estudados', () => {
    const progress = (topicId: string, mastery: number, sessions = 1) => ({
      topicId,
      status: 'LEARNING' as const,
      mastery,
      sessions,
      reviewStage: 1,
      lastStudiedAt: null,
      nextReviewAt: null,
      disciplineId: 'mat',
      discipline: 'Matemática',
    });
    const summary = summarizeProgress({
      ...base,
      history: [],
      progress: [
        progress('mat:a', 0.4),
        progress('mat:b', 0.8),
        progress('mat:c', 0, 0),
      ],
    });
    expect(summary.byDiscipline).toEqual([
      {
        disciplineId: 'mat',
        discipline: 'Matemática',
        mastery: 0.6,
        topics: 2,
      },
    ]);
    expect(summary.statusCounts.LEARNING).toBe(3);
  });

  it('valida entradas', () => {
    expect(() =>
      summarizeProgress({ ...base, history: [], timezoneOffsetMinutes: 2000 }),
    ).toThrow('timezoneOffsetMinutes');
    expect(() => summarizeProgress({ ...base, history: [], days: 0 })).toThrow(
      'days',
    );
    expect(() =>
      summarizeProgress({
        ...base,
        history: [record('2026-10-10T12:00:00.000Z', { correct: 9 })],
      }),
    ).toThrow('correct');
    expect(() =>
      summarizeProgress({
        ...base,
        history: [
          record('2026-10-10T12:00:00.000Z', {
            correct: 2,
            guessed: 3,
          }),
        ],
      }),
    ).toThrow('guessed');
  });
});
