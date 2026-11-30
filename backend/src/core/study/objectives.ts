// Objetivos do estudante: cada um é um tipo (ENEM, técnico, faculdade…) +
// o foco específico (curso, concurso, prova), com plano e trilha próprios.
// Regra pura — decide se um objetivo novo pode entrar na lista.

import type { StudyGoalId } from './starter-topics.js';
import {
  MAX_OBJECTIVES_BY_PLAN,
  type SubscriptionPlan,
} from '../subscription/plan-catalog.js';

export {
  MAX_OBJECTIVES_BY_PLAN,
  SUBSCRIPTION_PLANS,
  type SubscriptionPlan,
} from '../subscription/plan-catalog.js';

export interface ObjectiveRef {
  goal: StudyGoalId;
  /** Curso (técnico/faculdade), concurso ou prova — conforme o tipo. */
  focusId: string | null;
}

export type ObjectiveRejection =
  'LIMIT_REACHED' | 'DUPLICATE' | 'FOCUS_REQUIRED';

export type ObjectiveValidation =
  { ok: true } | { ok: false; reason: ObjectiveRejection; message: string };

/** Tipos em que o foco (curso/concurso) é obrigatório num objetivo novo. */
export const FOCUS_REQUIRED: readonly StudyGoalId[] = ['tecnico', 'concurso'];

/**
 * Tipos que podem se repetir com focos diferentes (dois cursos técnicos,
 * dois concursos…). Nos demais, um objetivo por tipo basta.
 */
/**
 * Foco reservado do objetivo que reúne todo o conteúdo importado (tipos `livre` e `reforco`, BR-PERSONAL-009):
 * só existe um por conta, qualquer que seja o tipo escolhido.
 */
export const PERSONAL_FOCUS = 'conteudo-pessoal';

export const REPEATABLE: readonly StudyGoalId[] = [
  'tecnico',
  'faculdade-pos',
  'concurso',
  'vestibular',
];

export function validateNewObjective(
  existing: readonly ObjectiveRef[],
  candidate: ObjectiveRef,
  plan: SubscriptionPlan = 'free',
): ObjectiveValidation {
  const limit = MAX_OBJECTIVES_BY_PLAN[plan];
  if (existing.length >= limit) {
    return {
      ok: false,
      reason: 'LIMIT_REACHED',
      message:
        plan === 'free'
          ? `No plano gratuito você estuda até ${limit} objetivos ao mesmo tempo. Remova um ou conheça os planos pagos.`
          : `Seu plano permite até ${limit} objetivos ao mesmo tempo.`,
    };
  }
  if (FOCUS_REQUIRED.includes(candidate.goal) && !candidate.focusId) {
    return {
      ok: false,
      reason: 'FOCUS_REQUIRED',
      message:
        candidate.goal === 'concurso'
          ? 'Escolha o concurso desse objetivo.'
          : 'Escolha o curso desse objetivo.',
    };
  }
  const duplicate = existing.some((o) =>
    candidate.focusId === PERSONAL_FOCUS
      ? o.focusId === PERSONAL_FOCUS
      : REPEATABLE.includes(candidate.goal)
        ? o.goal === candidate.goal && o.focusId === candidate.focusId
        : o.goal === candidate.goal,
  );
  if (duplicate) {
    return {
      ok: false,
      reason: 'DUPLICATE',
      message: 'Você já tem esse objetivo.',
    };
  }
  return { ok: true };
}
