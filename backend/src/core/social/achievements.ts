// Conquistas exibidas no perfil público. Regra pura e determinística: cada
// conquista tem uma meta numérica sobre as estatísticas de estudo; quem chama
// informa os números (vindos do resumo de progresso).

export interface AchievementStats {
  sessions: number;
  totalMinutes: number;
  bestStreak: number;
  masteredTopics: number;
  questions: number;
  errorsLogged: number;
}

export interface Achievement {
  id: string;
  label: string;
  description: string;
  icon: string;
  target: number;
  current: number;
  /** 0–1 */
  progress: number;
  unlocked: boolean;
}

interface Definition {
  id: string;
  label: string;
  description: string;
  icon: string;
  stat: keyof AchievementStats;
  target: number;
}

const DEFINITIONS: readonly Definition[] = [
  {
    id: 'first-session',
    label: 'Primeiro passo',
    description: 'Concluiu a primeira sessão de estudo.',
    icon: 'bi-flag',
    stat: 'sessions',
    target: 1,
  },
  {
    id: 'streak-3',
    label: 'Pegando ritmo',
    description: 'Estudou 3 dias seguidos.',
    icon: 'bi-fire',
    stat: 'bestStreak',
    target: 3,
  },
  {
    id: 'streak-7',
    label: 'Semana cheia',
    description: 'Estudou 7 dias seguidos.',
    icon: 'bi-calendar-check',
    stat: 'bestStreak',
    target: 7,
  },
  {
    id: 'streak-30',
    label: 'Constância de ferro',
    description: 'Estudou 30 dias seguidos.',
    icon: 'bi-gem',
    stat: 'bestStreak',
    target: 30,
  },
  {
    id: 'hours-10',
    label: '10 horas',
    description: 'Somou 10 horas de estudo.',
    icon: 'bi-hourglass-split',
    stat: 'totalMinutes',
    target: 600,
  },
  {
    id: 'hours-50',
    label: '50 horas',
    description: 'Somou 50 horas de estudo.',
    icon: 'bi-stopwatch',
    stat: 'totalMinutes',
    target: 3000,
  },
  {
    id: 'first-mastered',
    label: 'Domínio',
    description: 'Dominou o primeiro assunto.',
    icon: 'bi-trophy',
    stat: 'masteredTopics',
    target: 1,
  },
  {
    id: 'mastered-10',
    label: 'Especialista',
    description: 'Dominou 10 assuntos.',
    icon: 'bi-award',
    stat: 'masteredTopics',
    target: 10,
  },
  {
    id: 'questions-100',
    label: 'Cem questões',
    description: 'Resolveu 100 questões.',
    icon: 'bi-ui-checks',
    stat: 'questions',
    target: 100,
  },
  {
    id: 'error-hunter',
    label: 'Caçador de erros',
    description: 'Registrou 10 erros no caderno.',
    icon: 'bi-journal-x',
    stat: 'errorsLogged',
    target: 10,
  },
];

export function computeAchievements(stats: AchievementStats): Achievement[] {
  for (const [key, value] of Object.entries(stats)) {
    if (!Number.isFinite(value) || value < 0) {
      throw new Error(`${key} must be a non-negative number`);
    }
  }
  return DEFINITIONS.map(({ stat, ...definition }) => {
    const current = Math.min(stats[stat], definition.target);
    return {
      ...definition,
      current,
      progress: Math.round((current / definition.target) * 100) / 100,
      unlocked: stats[stat] >= definition.target,
    };
  });
}
