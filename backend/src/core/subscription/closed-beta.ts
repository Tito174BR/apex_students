import type { SubscriptionPlan } from './plan-catalog.js';
import type { AccountRole } from '../ports/auth-repository.js';
import { PLAN_RANK } from './beta.js';

/**
 * Closed beta (BR-BETA-002 a 005): grupo convidado pelo painel para testar antes e dar
 * feedback constante. Sem prazo: vale até a equipe encerrar (uma pessoa ou o grupo).
 */
export const CLOSED_BETA_PLAN: SubscriptionPlan = 'pro';

/** Participa quem tem convite aberto para o e-mail da conta, já verificado (BR-BETA-003). */
export function isClosedBetaMember(input: {
  emailVerified: boolean;
  openInvite: boolean;
}): boolean {
  return input.emailVerified && input.openInvite;
}

/** Enquanto participa, vale o melhor entre o plano atual e o do closed beta (BR-BETA-004). */
export function planWithClosedBeta(
  plan: SubscriptionPlan,
  member: boolean,
): SubscriptionPlan {
  return member && PLAN_RANK[CLOSED_BETA_PLAN] > PLAN_RANK[plan]
    ? CLOSED_BETA_PLAN
    : plan;
}

/**
 * Portão do closed beta (BR-BETA-006): ligado, quem não tem convite aberto fica de fora,
 * mesmo com conta antiga. A equipe (papel de equipe ou área do painel) sempre entra.
 */
export function closedBetaLocksOut(input: {
  gateEnabled: boolean;
  openInvite: boolean;
  role: AccountRole;
  panelAreas: readonly string[];
}): boolean {
  if (!input.gateEnabled || input.openInvite) return false;
  return !STAFF_ROLES.has(input.role) && input.panelAreas.length === 0;
}

/**
 * No cadastro, o convite só vale provado (BR-BETA-006): token do link do e-mail de convite,
 * ou login do Google no mesmo e-mail. Só saber um e-mail convidado não basta.
 */
export function registrationInviteProven(input: {
  openInvite: boolean;
  inviteTokenMatches: boolean;
  googleVerified: boolean;
}): boolean {
  return input.inviteTokenMatches || (input.openInvite && input.googleVerified);
}

const STAFF_ROLES = new Set<AccountRole>(['ADMIN', 'REVIEWER', 'SERVICE']);
