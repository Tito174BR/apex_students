// Tempo de estudo do passo a passo (BR-STUDY-011, decidido em 2026-11-12): Gratuito 1h30,
// Pro 4h e Apex 6h seguidas; depois de 3 horas sem estudar, o tempo recarrega inteiro.
// Flashcards e jogos não contam. Conta ADMIN não tem limite.
import {
  PLAN_CATALOG,
  type SubscriptionPlan,
} from '../subscription/plan-catalog.js';

export const STUDY_RECHARGE_MS = 3 * 60 * 60 * 1000;
/** Um pulso conta no máximo isto (o cliente manda a cada ~30 s). */
export const STUDY_HEARTBEAT_MAX_SECONDS = 60;

export interface StudyTimeState {
  usedSeconds: number;
  lastActivityAt: string | null;
}

export interface StudyTimeStatus {
  /** `null` = sem limite (ADMIN). */
  limitSeconds: number | null;
  usedSeconds: number;
  remainingSeconds: number | null;
  blocked: boolean;
  /** Quando recarrega inteiro se a pessoa não estudar mais; `null` sem uso. */
  rechargeAt: string | null;
}

export function studyLimitSeconds(
  plan: SubscriptionPlan,
  role: string,
): number | null {
  return role === 'ADMIN'
    ? null
    : PLAN_CATALOG[plan].limits.studyMinutesPerWindow * 60;
}

/** Uso que ainda vale: 3 horas sem estudar zera. */
export function effectiveUsedSeconds(
  state: StudyTimeState | null,
  now: Date,
): number {
  if (!state?.lastActivityAt) return 0;
  return now.getTime() - Date.parse(state.lastActivityAt) >= STUDY_RECHARGE_MS
    ? 0
    : Math.max(0, Math.floor(state.usedSeconds));
}

export function studyTimeStatus(
  plan: SubscriptionPlan,
  role: string,
  state: StudyTimeState | null,
  now: Date,
): StudyTimeStatus {
  const limitSeconds = studyLimitSeconds(plan, role);
  const usedSeconds = effectiveUsedSeconds(state, now);
  const rechargeAt =
    usedSeconds > 0 && state?.lastActivityAt
      ? new Date(
          Date.parse(state.lastActivityAt) + STUDY_RECHARGE_MS,
        ).toISOString()
      : null;
  return {
    limitSeconds,
    usedSeconds,
    remainingSeconds:
      limitSeconds === null ? null : Math.max(0, limitSeconds - usedSeconds),
    blocked: limitSeconds !== null && usedSeconds >= limitSeconds,
    rechargeAt,
  };
}

/**
 * Soma um pulso do cliente: no máximo 60 s e nunca mais que o tempo de relógio desde o pulso
 * anterior (+5 s de folga). Sem limite: soma igual, só para medir.
 */
export function applyHeartbeat(
  state: StudyTimeState | null,
  seconds: number,
  now: Date,
): StudyTimeState {
  const used = effectiveUsedSeconds(state, now);
  const sinceLast = state?.lastActivityAt
    ? (now.getTime() - Date.parse(state.lastActivityAt)) / 1000 + 5
    : STUDY_HEARTBEAT_MAX_SECONDS;
  const counted = Math.max(
    0,
    Math.min(
      Math.floor(seconds),
      STUDY_HEARTBEAT_MAX_SECONDS,
      Math.floor(sinceLast),
    ),
  );
  return { usedSeconds: used + counted, lastActivityAt: now.toISOString() };
}
