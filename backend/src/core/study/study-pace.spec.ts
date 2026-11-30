import { describe, expect, it } from 'vitest';
import { studyPace } from './study-pace.js';

const now = '2026-11-16T12:00:00.000Z';
const weeksAgo = (weeks: number) =>
  new Date(Date.parse(now) - weeks * 7 * 86_400_000).toISOString();

describe('studyPace (BR-STUDY-019)', () => {
  it('projeta as semanas que faltam pelo ritmo desde a primeira sessão', () => {
    // 4 assuntos em 2 semanas = 2 por semana; faltam 8 → 4 semanas; 2 + 4 = 6 ≤ 13.
    expect(
      studyPace({
        studied: 4,
        total: 12,
        firstStudiedAt: weeksAgo(2),
        now,
        timeToAchieve: '1a3meses',
      }),
    ).toEqual({ weeksLeft: 4, onTrack: true });
  });

  it('fora do prazo quando o ritmo não alcança o teto da faixa', () => {
    // 1 assunto em 4 semanas; faltam 9 → 36 semanas; 4 + 36 > 13.
    expect(
      studyPace({
        studied: 1,
        total: 10,
        firstStudiedAt: weeksAgo(4),
        now,
        timeToAchieve: '1a3meses',
      }),
    ).toEqual({ weeksLeft: 36, onTrack: false });
  });

  it('menos de uma semana de histórico conta como uma semana', () => {
    expect(
      studyPace({
        studied: 2,
        total: 10,
        firstStudiedAt: weeksAgo(1 / 7),
        now,
        timeToAchieve: 'menos1mes',
      }),
    ).toEqual({ weeksLeft: 4, onTrack: false });
  });

  it('sem prazo para comparar, sem estudo ou tudo estudado', () => {
    const base = { total: 5, firstStudiedAt: weeksAgo(1), now };
    expect(
      studyPace({ ...base, studied: 1, timeToAchieve: 'mais1ano' })?.onTrack,
    ).toBeNull();
    expect(
      studyPace({ ...base, studied: 1, timeToAchieve: null })?.onTrack,
    ).toBeNull();
    expect(
      studyPace({ ...base, studied: 0, timeToAchieve: '1a3meses' }),
    ).toBeNull();
    expect(
      studyPace({ ...base, studied: 5, timeToAchieve: '1a3meses' }),
    ).toEqual({ weeksLeft: 0, onTrack: true });
    expect(
      studyPace({
        ...base,
        studied: 1,
        firstStudiedAt: null,
        timeToAchieve: '1a3meses',
      }),
    ).toBeNull();
  });
});
