// Ranking do perfil no molde do League of Legends: Ferro → Bronze → Prata →
// Ouro → Platina → Esmeralda → Diamante (divisões IV a I) e depois Mestre,
// Grão-Mestre e Desafiante (sem divisão). Regra pura e determinística.
//
// Decisão pedagógica (docs/pedagogia, regra 13 e "não comparar
// negativamente"): os pontos medem o que foi APRENDIDO, não volume. Contam o
// domínio dos assuntos (soma do mastery 0–1 de cada assunto estudado, que o
// backend já calcula em core/study/topic-progress) e cai um pouco quando a
// revisão espaçada atrasa. Horas, sessões e quantidade de questões NÃO
// contam. O ranking é individual (o seu elo), sem tabela de posições.

export type RankTier =
  | 'IRON'
  | 'BRONZE'
  | 'SILVER'
  | 'GOLD'
  | 'PLATINUM'
  | 'EMERALD'
  | 'DIAMOND'
  | 'MASTER'
  | 'GRANDMASTER'
  | 'CHALLENGER';

export type RankDivision = 'IV' | 'III' | 'II' | 'I';

export interface RankInput {
  /** Soma do mastery (0–1) de todos os assuntos estudados. */
  masterySum: number;
  /** Assuntos com revisão vencida (revisão espaçada atrasada). */
  overdueReviews: number;
}

export interface UserRank {
  tier: RankTier;
  division: RankDivision | null;
  /** "Prata II", "Mestre"… */
  label: string;
  points: number;
  /** Pontos onde começa a divisão atual. */
  floor: number;
  /** Pontos da próxima divisão/elo (null no topo). */
  nextAt: number | null;
  /** Rótulo do próximo degrau (null no topo). */
  nextLabel: string | null;
  /** 0–1 dentro da divisão atual (1 no topo). */
  progress: number;
}

/** Cada assunto dominado por completo vale 100 pontos. */
export const POINTS_PER_MASTERY = 100;
/** Cada revisão atrasada tira 15 pontos (no máximo 300). */
export const OVERDUE_PENALTY = 15;
export const MAX_OVERDUE_PENALTY = 300;

const DIVISIONS: readonly RankDivision[] = ['IV', 'III', 'II', 'I'];

/** Elos com divisão: começo do elo e largura de cada divisão. */
const LADDER: readonly {
  tier: RankTier;
  label: string;
  start: number;
  step: number;
}[] = [
  { tier: 'IRON', label: 'Ferro', start: 0, step: 50 },
  { tier: 'BRONZE', label: 'Bronze', start: 200, step: 100 },
  { tier: 'SILVER', label: 'Prata', start: 600, step: 150 },
  { tier: 'GOLD', label: 'Ouro', start: 1200, step: 200 },
  { tier: 'PLATINUM', label: 'Platina', start: 2000, step: 250 },
  { tier: 'EMERALD', label: 'Esmeralda', start: 3000, step: 300 },
  { tier: 'DIAMOND', label: 'Diamante', start: 4200, step: 400 },
];

/** Elos do topo, sem divisão. */
const APEX: readonly { tier: RankTier; label: string; start: number }[] = [
  { tier: 'MASTER', label: 'Mestre', start: 5800 },
  { tier: 'GRANDMASTER', label: 'Grão-Mestre', start: 7000 },
  { tier: 'CHALLENGER', label: 'Desafiante', start: 8500 },
];

interface Step {
  tier: RankTier;
  division: RankDivision | null;
  label: string;
  floor: number;
}

/** Todos os degraus em ordem: Ferro IV … Diamante I, Mestre, Grão-Mestre, Desafiante. */
export const RANK_STEPS: readonly Step[] = [
  ...LADDER.flatMap((tier) =>
    DIVISIONS.map((division, i) => ({
      tier: tier.tier,
      division,
      label: `${tier.label} ${division}`,
      floor: tier.start + i * tier.step,
    })),
  ),
  ...APEX.map((tier) => ({
    tier: tier.tier,
    division: null,
    label: tier.label,
    floor: tier.start,
  })),
];

export function rankPoints(input: RankInput): number {
  const { masterySum, overdueReviews } = input;
  if (!Number.isFinite(masterySum) || masterySum < 0) {
    throw new Error('masterySum must be a non-negative number');
  }
  if (!Number.isInteger(overdueReviews) || overdueReviews < 0) {
    throw new Error('overdueReviews must be a non-negative integer');
  }
  const penalty = Math.min(
    overdueReviews * OVERDUE_PENALTY,
    MAX_OVERDUE_PENALTY,
  );
  return Math.max(0, Math.round(masterySum * POINTS_PER_MASTERY) - penalty);
}

export function rankFromPoints(points: number): UserRank {
  if (!Number.isFinite(points) || points < 0) {
    throw new Error('points must be a non-negative number');
  }
  const value = Math.floor(points);
  let index = 0;
  for (let i = 0; i < RANK_STEPS.length; i++) {
    if (RANK_STEPS[i]!.floor <= value) index = i;
  }
  const step = RANK_STEPS[index]!;
  const next = RANK_STEPS[index + 1] ?? null;
  return {
    tier: step.tier,
    division: step.division,
    label: step.label,
    points: value,
    floor: step.floor,
    nextAt: next?.floor ?? null,
    nextLabel: next?.label ?? null,
    progress: next ? (value - step.floor) / (next.floor - step.floor) : 1,
  };
}

export function computeRank(input: RankInput): UserRank {
  return rankFromPoints(rankPoints(input));
}

export interface RankLadder {
  steps: {
    tier: RankTier;
    division: RankDivision | null;
    label: string;
    floor: number;
  }[];
  pointsPerMastery: number;
  overduePenalty: number;
  maxOverduePenalty: number;
}

/** A escada completa e as regras de pontos, pra página que explica o ranking. */
export function rankLadder(): RankLadder {
  return {
    steps: RANK_STEPS.map((step) => ({ ...step })),
    pointsPerMastery: POINTS_PER_MASTERY,
    overduePenalty: OVERDUE_PENALTY,
    maxOverduePenalty: MAX_OVERDUE_PENALTY,
  };
}
