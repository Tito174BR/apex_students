import type { SubscriptionPlan } from './plan-catalog.js';

/**
 * Programa beta (BR-SUBSCRIPTION-009): quem entra no app até o prazo ganha o
 * plano Pro por 90 dias a partir da entrada, uma única vez por conta.
 *
 * Trocar para 'apex' vale só para quem entra depois: o plano fica gravado em
 * `identity.beta_enrollments`. Para mudar quem já entrou, atualize essa tabela
 * (ver docs/PLANOS_E_LIMITES.md). Textos fixos que citam o plano: `BETA_PLAN_LABEL`
 * em frontend/src/lib/planLabels.ts.
 */
export const BETA_PLAN: SubscriptionPlan = 'pro';
export const BETA_DAYS = 90;
/**
 * Fim do dia 14/01/2027 em São Paulo (UTC-3, sem horário de verão): a entrada
 * vale para qualquer instante anterior a 15/01/2027 00:00 em São Paulo.
 */
export const BETA_ENROLLMENT_DEADLINE = new Date('2027-01-15T03:00:00.000Z');

export interface BetaEnrollment {
  enrolledAt: Date;
  expiresAt: Date;
  plan: SubscriptionPlan;
}

export const PLAN_RANK: Readonly<Record<SubscriptionPlan, number>> = {
  free: 0,
  pro: 1,
  apex: 2,
};

export function canEnrollInBeta(input: {
  now: Date;
  alreadyEnrolled: boolean;
}): boolean {
  return (
    !input.alreadyEnrolled &&
    input.now.getTime() < BETA_ENROLLMENT_DEADLINE.getTime()
  );
}

/** 90 dias corridos depois da entrada (UTC, sem ajuste de horário de verão). */
export function betaExpiresAt(enrolledAt: Date): Date {
  const target = new Date(enrolledAt.getTime());
  target.setUTCDate(target.getUTCDate() + BETA_DAYS);
  return target;
}

export function isBetaActive(
  beta: Pick<BetaEnrollment, 'expiresAt'> | null,
  now: Date,
): boolean {
  return beta !== null && beta.expiresAt.getTime() > now.getTime();
}

/** O plano que vale hoje: o melhor entre o pago e o do beta ainda vigente. */
export function effectivePlan(
  paid: SubscriptionPlan,
  beta: BetaEnrollment | null,
  now: Date,
): SubscriptionPlan {
  if (!beta || !isBetaActive(beta, now)) return paid;
  return PLAN_RANK[beta.plan] > PLAN_RANK[paid] ? beta.plan : paid;
}
