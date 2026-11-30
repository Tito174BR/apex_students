// Ritmo até o prazo do plano (BR-STUDY-019): com o ritmo de assuntos estudados por semana desde a
// primeira sessão do objetivo, quantas semanas faltam para estudar todos e se isso cabe no prazo
// que o aluno escolheu no plano. Regra pura.

import type { TIME_TO_ACHIEVE } from './study-plan.js';

type TimeToAchieve = (typeof TIME_TO_ACHIEVE)[number];

const WEEK_MS = 7 * 86_400_000;

/** Teto de cada faixa de prazo, em semanas; "mais de 1 ano" não tem teto. */
export const DEADLINE_WEEKS: Record<TimeToAchieve, number | null> = {
  menos1mes: 4,
  '1a3meses': 13,
  '3a6meses': 26,
  '6a12meses': 52,
  mais1ano: null,
};

export interface StudyPace {
  /** Semanas que faltam no ritmo atual (0 = todos estudados). */
  weeksLeft: number;
  /** Cabe no prazo do plano; `null` sem prazo para comparar. */
  onTrack: boolean | null;
}

export function studyPace(input: {
  studied: number;
  total: number;
  firstStudiedAt: string | null;
  now: string;
  timeToAchieve: TimeToAchieve | null;
}): StudyPace | null {
  const first = input.firstStudiedAt ? Date.parse(input.firstStudiedAt) : NaN;
  if (!input.studied || !input.total || Number.isNaN(first)) return null;
  // Menos de uma semana de histórico conta como uma: 2 assuntos no 1º dia não viram 14 por semana.
  const elapsedWeeks = Math.max(1, (Date.parse(input.now) - first) / WEEK_MS);
  const remaining = Math.max(0, input.total - input.studied);
  const weeksLeft = Math.ceil(remaining / (input.studied / elapsedWeeks));
  const limit = input.timeToAchieve
    ? DEADLINE_WEEKS[input.timeToAchieve]
    : null;
  return {
    weeksLeft,
    onTrack:
      limit === null ? null : Math.ceil(elapsedWeeks) + weeksLeft <= limit,
  };
}
