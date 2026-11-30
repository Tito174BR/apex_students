import type { SubscriptionPlan } from './plan-catalog.js';

/**
 * Corações das questões geradas por IA (BR-AI-008). Contabilidade separada dos
 * tokens: cada geração de questões gasta um coração. Os corações expiram por
 * semana: toda segunda-feira, 00:00 em São Paulo, o saldo volta ao máximo do
 * plano (o que sobrou não acumula, o que faltou é reposto).
 */
export interface HeartRule {
  max: number;
}

export const HEART_RULES: Readonly<Record<SubscriptionPlan, HeartRule>> = {
  free: { max: 35 },
  pro: { max: 70 },
  apex: { max: 120 },
};

/** O que fica gravado: corações no momento `updatedAt` (a renovação semanal é calculada na leitura). */
export interface StoredHearts {
  hearts: number;
  updatedAt: Date;
}

export interface HeartsStatus {
  plan: SubscriptionPlan;
  hearts: number;
  max: number;
  /** Próxima renovação semanal (ISO): segunda-feira 00:00 em São Paulo. */
  renewsAt: string;
}

const HOUR = 3_600_000;
/** São Paulo não tem horário de verão (UTC-3 fixo). */
const SAO_PAULO_OFFSET = 3 * HOUR;
const WEEK = 7 * 24 * HOUR;

/** Início (segunda-feira 00:00 em São Paulo) da semana que contém `date`. */
export function weekStart(date: Date): Date {
  const local = new Date(date.getTime() - SAO_PAULO_OFFSET);
  const sinceMonday = (local.getUTCDay() + 6) % 7;
  const monday = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate() - sinceMonday,
  );
  return new Date(monday + SAO_PAULO_OFFSET);
}

function clampToPlan(plan: SubscriptionPlan, hearts: number): number {
  return Math.max(0, Math.min(HEART_RULES[plan].max, Math.floor(hearts)));
}

/** Estado gravado já com a renovação aplicada até `now`. Sem registro, o estudante começa com tudo. */
export function settleHearts(
  plan: SubscriptionPlan,
  stored: StoredHearts | null,
  now: Date,
): StoredHearts {
  const max = HEART_RULES[plan].max;
  if (!stored) return { hearts: max, updatedAt: now };
  if (weekStart(stored.updatedAt).getTime() < weekStart(now).getTime()) {
    return { hearts: max, updatedAt: now };
  }
  return {
    hearts: clampToPlan(plan, stored.hearts),
    updatedAt: stored.updatedAt,
  };
}

export function heartsStatus(
  plan: SubscriptionPlan,
  stored: StoredHearts | null,
  now: Date,
): HeartsStatus {
  const settled = settleHearts(plan, stored, now);
  return {
    plan,
    hearts: settled.hearts,
    max: HEART_RULES[plan].max,
    renewsAt: new Date(weekStart(now).getTime() + WEEK).toISOString(),
  };
}

export type SpendResult =
  { ok: true; next: StoredHearts } | { ok: false; next: StoredHearts };

/** Gasta um coração; sem nenhum, não muda nada. */
export function spendHeart(
  plan: SubscriptionPlan,
  stored: StoredHearts | null,
  now: Date,
): SpendResult {
  const settled = settleHearts(plan, stored, now);
  if (settled.hearts < 1) return { ok: false, next: settled };
  return { ok: true, next: { hearts: settled.hearts - 1, updatedAt: now } };
}

/** Devolve o coração de uma geração que falhou (a pessoa não recebeu questões). */
export function refundHeart(
  plan: SubscriptionPlan,
  stored: StoredHearts | null,
  now: Date,
): StoredHearts {
  const settled = settleHearts(plan, stored, now);
  return {
    hearts: Math.min(HEART_RULES[plan].max, settled.hearts + 1),
    updatedAt: settled.updatedAt,
  };
}
