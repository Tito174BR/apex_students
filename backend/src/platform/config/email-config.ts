import { DEFAULT_SUPPORT_EMAIL } from '../../infrastructure/email/email-templates.js';

export interface EmailConfig {
  /** Sem provider ou `SMTP_HOST`, o envio fica desligado. */
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    requireTls: boolean;
    verifyOnStart: boolean;
    connectionTimeoutMs: number;
    socketTimeoutMs: number;
    user?: string;
    password?: string;
  } | null;
  from: string;
  appUrl: string;
  supportEmail: string;
}

export const EMAIL_CONFIG = Symbol('EMAIL_CONFIG');

export function loadEmailConfig(
  env: NodeJS.ProcessEnv = process.env,
): EmailConfig {
  const provider = optionalProvider(env.SMTP_PROVIDER);
  const host =
    env.SMTP_HOST?.trim() || (provider === 'sender' ? 'smtp.sender.net' : '');
  const port = Number(env.SMTP_PORT);
  const supportEmail = env.SUPPORT_EMAIL?.trim() || DEFAULT_SUPPORT_EMAIL;
  const user = env.SMTP_USER?.trim();
  const password = env.SMTP_PASSWORD?.trim();
  if (Boolean(user) !== Boolean(password)) {
    throw new Error('SMTP_USER e SMTP_PASSWORD devem ser configurados juntos');
  }
  if (provider === 'sender' && (!user || !password)) {
    throw new Error('Sender SMTP exige SMTP_USER e SMTP_PASSWORD');
  }
  const secure = boolean(env.SMTP_SECURE, false);
  if (provider === 'sender' && secure) {
    throw new Error('Sender SMTP usa STARTTLS; configure SMTP_SECURE=false');
  }
  const smtpPort = Number.isInteger(port) && port > 0 ? port : 587;
  if (provider === 'sender' && ![25, 587, 2525].includes(smtpPort)) {
    throw new Error('Sender SMTP aceita somente as portas 25, 587 ou 2525');
  }
  return {
    smtp: host
      ? {
          host,
          port: smtpPort,
          secure,
          requireTls: boolean(env.SMTP_REQUIRE_TLS, provider === 'sender'),
          verifyOnStart: boolean(
            env.SMTP_VERIFY_ON_START,
            env.APP_ENV === 'production',
          ),
          connectionTimeoutMs: positiveInteger(
            env.SMTP_CONNECTION_TIMEOUT_MS,
            10_000,
          ),
          socketTimeoutMs: positiveInteger(env.SMTP_SOCKET_TIMEOUT_MS, 30_000),
          ...(user ? { user } : {}),
          ...(password ? { password } : {}),
        }
      : null,
    from: env.EMAIL_FROM?.trim() || `Apex Student <${supportEmail}>`,
    appUrl: (env.APP_PUBLIC_URL?.trim() || 'http://localhost:5173').replace(
      /\/+$/,
      '',
    ),
    supportEmail,
  };
}

/** Sem limites o nodemailer espera até 2 min para conectar e 10 min em silêncio, e o cadastro aguarda o envio. */
export const SMTP_TIMEOUTS = {
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 15_000,
} as const;
function optionalProvider(value: string | undefined): 'sender' | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return undefined;
  if (normalized !== 'sender') throw new Error('SMTP_PROVIDER inválido');
  return normalized;
}

function boolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error('configuração SMTP booleana inválida');
}

function positiveInteger(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0)
    throw new Error('timeout SMTP inválido');
  return parsed;
}
