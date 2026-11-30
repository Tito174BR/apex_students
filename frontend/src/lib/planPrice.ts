import type { PlanDefinition } from '@/lib/api'

/**
 * Valor só de exibição enquanto a Aurora Payments não publica a versão comercial
 * (docs/PLANOS_E_LIMITES.md). Não habilita assinatura: cobrar continua dependendo
 * do preço da Aurora (`priceCents`), que tem prioridade quando existe.
 */
export const REFERENCE_PRICE_CENTS: Partial<Record<PlanDefinition['id'], number>> = {
  pro: 1999,
  apex: 2999,
}

export function displayCents(plan: Pick<PlanDefinition, 'id' | 'priceCents'>): number | null {
  return plan.priceCents ?? REFERENCE_PRICE_CENTS[plan.id] ?? null
}
