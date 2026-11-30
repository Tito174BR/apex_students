// Verificação de e-mail depois do primeiro login (BR-AUTH-001 a 003). A conta é
// criada e entra na hora; até confirmar o e-mail ela não usa o tutor de IA nem
// escreve no social (ler continua livre). Regras puras.

/** O link do e-mail vale 24 horas. */
export const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
/** Intervalo mínimo entre dois envios para a mesma conta. */
export const RESEND_COOLDOWN_SECONDS = 60;
/** Máximo de e-mails de verificação por conta, nas últimas 24 horas. */
export const RESEND_MAX_PER_DAY = 5;

export interface VerificationGateInput {
  /** `AUTH_REQUIRE_EMAIL_VERIFICATION` ligado e envio de e-mail configurado. */
  required: boolean;
  emailVerifiedAt: string | null;
}

/** Tutor de IA e escrita no social exigem e-mail confirmado quando a verificação está ligada. */
export function canUseVerifiedFeatures(input: VerificationGateInput): boolean {
  return !input.required || input.emailVerifiedAt !== null;
}

export type ResendDecision =
  | { ok: true }
  | { ok: false; reason: 'ALREADY_VERIFIED' }
  | { ok: false; reason: 'COOLDOWN'; retryAfterSeconds: number }
  | { ok: false; reason: 'DAILY_LIMIT' };

export function decideResend(input: {
  emailVerifiedAt: string | null;
  lastSentAt: Date | null;
  sentLast24h: number;
  now: Date;
}): ResendDecision {
  if (input.emailVerifiedAt !== null) {
    return { ok: false, reason: 'ALREADY_VERIFIED' };
  }
  if (input.sentLast24h >= RESEND_MAX_PER_DAY) {
    return { ok: false, reason: 'DAILY_LIMIT' };
  }
  if (input.lastSentAt) {
    const elapsed = (input.now.getTime() - input.lastSentAt.getTime()) / 1000;
    if (elapsed < RESEND_COOLDOWN_SECONDS) {
      return {
        ok: false,
        reason: 'COOLDOWN',
        retryAfterSeconds: Math.ceil(RESEND_COOLDOWN_SECONDS - elapsed),
      };
    }
  }
  return { ok: true };
}
