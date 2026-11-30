export interface PaymentsConfig {
  baseUrl: string;
  internalApiKey: string;
  /** Assina cada chamada com HMAC (ADR-013); a Aurora exige quando tem o mesmo segredo. */
  signingSecret?: string;
  timeoutMs: number;
}

export const PAYMENTS_WEBHOOK_TOKEN = Symbol('PAYMENTS_WEBHOOK_TOKEN');

/**
 * Sem `PAYMENTS_API_URL` a integração fica desligada: os planos pagos aparecem
 * sem preço e assinar responde 503 (nada de valor inventado).
 */
export function loadPaymentsConfig(
  env: NodeJS.ProcessEnv = process.env,
): PaymentsConfig | null {
  const url = (env.PAYMENTS_API_URL ?? env.PAYMENTS_API_BASE_URL)?.trim();
  if (!url) return null;

  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('PAYMENTS_API_URL must use http or https');
  }
  const internalApiKey = env.PAYMENTS_INTERNAL_API_KEY?.trim();
  if (!internalApiKey) {
    throw new Error(
      'PAYMENTS_INTERNAL_API_KEY is required with PAYMENTS_API_URL',
    );
  }
  const signingSecret = env.PAYMENTS_SIGNING_SECRET?.trim() || undefined;
  if (
    signingSecret &&
    (signingSecret.length < 32 ||
      /\s/.test(signingSecret) ||
      signingSecret === internalApiKey)
  ) {
    throw new Error(
      'PAYMENTS_SIGNING_SECRET needs 32+ chars and must differ from PAYMENTS_INTERNAL_API_KEY',
    );
  }
  const timeoutMs = Number(env.PAYMENTS_TIMEOUT_MS ?? 70_000);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000) {
    throw new Error('PAYMENTS_TIMEOUT_MS must be an integer >= 1000');
  }

  return {
    baseUrl: parsed.toString().replace(/\/$/, ''),
    internalApiKey,
    ...(signingSecret ? { signingSecret } : {}),
    timeoutMs,
  };
}

export function loadPaymentsWebhookToken(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const token = env.PAYMENTS_CONSUMER_WEBHOOK_TOKEN?.trim();
  if (!token) return null;
  if (token.length < 32 || token.length > 255 || /\s/.test(token)) {
    throw new Error('PAYMENTS_CONSUMER_WEBHOOK_TOKEN inválido');
  }
  return token;
}
