// Recuperação de senha (BR-AUTH-010). Regras puras.

/** O link do e-mail vale 1 hora. */
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
/** Intervalo mínimo entre dois pedidos para a mesma conta. */
export const PASSWORD_RESET_COOLDOWN_SECONDS = 60;
/** Máximo de e-mails de recuperação por conta, nas últimas 24 horas. */
export const PASSWORD_RESET_MAX_PER_DAY = 5;

/** `true` quando o pedido pode gerar um e-mail; fora disso responde igual, sem enviar. */
export function canSendPasswordReset(input: {
  lastSentAt: Date | null;
  sentLast24h: number;
  now: Date;
}): boolean {
  if (input.sentLast24h >= PASSWORD_RESET_MAX_PER_DAY) return false;
  if (!input.lastSentAt) return true;
  return (
    input.now.getTime() - input.lastSentAt.getTime() >=
    PASSWORD_RESET_COOLDOWN_SECONDS * 1000
  );
}
