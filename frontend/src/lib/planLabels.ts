import type { SubscriptionPlan } from '@/types/api'

export const PLAN_LABELS: Record<SubscriptionPlan, string> = {
  free: 'Gratuito',
  pro: 'Pro',
  apex: 'Apex',
}

/**
 * Plano do beta nos textos fixos (Ajuda, Sobre, Termos), que não conhecem a conta. Manter igual a
 * `BETA_PLAN` do backend; as telas que conhecem a conta usam o plano que o servidor manda.
 */
export const BETA_PLAN_LABEL = PLAN_LABELS.pro

/** O que cada plano inclui, para a boas-vindas do beta. Números de `PLAN_CATALOG` no backend. */
export const BETA_BENEFITS: Record<SubscriptionPlan, string[]> = {
  free: [],
  pro: [
    'Tutor de IA sem limite diário, com respostas de até 1.000 caracteres e 300 mil tokens por mês',
    'Até 4 objetivos de estudo e 5 matérias ativas',
    'Até 10 conversas guardadas e 10 flashcards novos por dia',
    'Corações de questões geradas por IA: 70 por semana',
    'Até 5 pesquisas na web por mês nos assuntos pessoais (experimental)',
  ],
  apex: [
    'Tutor de IA com respostas de até 2.000 caracteres e 600 mil tokens por mês',
    'Até 10 objetivos de estudo e matérias sem limite',
    'Até 30 conversas guardadas e 20 flashcards novos por dia',
    'Corações de questões geradas por IA: 120 por semana',
    'Até 10 pesquisas na web por mês nos assuntos pessoais (experimental)',
  ],
}
