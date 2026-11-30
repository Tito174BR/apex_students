import { computeAchievements, type AchievementStats } from './achievements.js';

const zero: AchievementStats = {
  sessions: 0,
  totalMinutes: 0,
  bestStreak: 0,
  masteredTopics: 0,
  questions: 0,
  errorsLogged: 0,
};

describe('computeAchievements', () => {
  it('tudo bloqueado pra quem ainda não estudou', () => {
    const achievements = computeAchievements(zero);
    expect(achievements.every((a) => !a.unlocked && a.progress === 0)).toBe(
      true,
    );
  });

  it('desbloqueia ao bater a meta e mostra o progresso das demais', () => {
    const achievements = computeAchievements({
      ...zero,
      sessions: 4,
      bestStreak: 5,
      totalMinutes: 300,
    });
    const byId = Object.fromEntries(achievements.map((a) => [a.id, a]));
    expect(byId['first-session']!.unlocked).toBe(true);
    expect(byId['streak-3']!.unlocked).toBe(true);
    expect(byId['streak-7']).toMatchObject({
      unlocked: false,
      current: 5,
      progress: 0.71,
    });
    expect(byId['hours-10']).toMatchObject({ unlocked: false, progress: 0.5 });
  });

  it('progresso nunca passa de 100%', () => {
    const achievement = computeAchievements({ ...zero, sessions: 99 })[0]!;
    expect(achievement).toMatchObject({
      current: 1,
      progress: 1,
      unlocked: true,
    });
  });

  it('rejeita números inválidos', () => {
    expect(() => computeAchievements({ ...zero, questions: -1 })).toThrow(
      'questions',
    );
  });
});
