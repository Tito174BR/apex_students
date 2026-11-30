export interface AuthConfig {
  hcaptchaSecretKey?: string;
  googleClientId?: string;
  jwtSecret?: string;
  jwtIssuer: string;
  jwtAudience: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  googleOnboardingTtlSeconds: number;
  realtimeTicketTtlSeconds: number;
  termsVersion: string;
  secureCookies: boolean;
  /** Só com `APP_ENV=dev` ou `development`, login e cadastro por localhost dispensam o captcha (staging e preview não). */
  skipCaptchaOnLocalhost: boolean;
  /** Só com `APP_ENV=dev` ou `development`: o login não pede segundo fator nem exige cadastro dele (nunca em produção). */
  skipMfa?: boolean;
  requireEmailVerification: boolean;
  /** Cifra os segredos do app autenticador (ADR-013). Sem ela, só o app autenticador fica indisponível. */
  mfaEncryptionKey?: string;
  /** Origens aceitas nas passkeys: as mesmas do CORS (app e painel). */
  webauthnOrigins: string[];
}

export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

/** Só com `APP_ENV=dev` ou `development`: sem segundo fator no login nem no painel (nunca em produção). */
export function mfaSkipped(env: NodeJS.ProcessEnv = process.env): boolean {
  return ['dev', 'development'].includes(env.APP_ENV ?? '');
}

export function loadAuthConfig(
  env: NodeJS.ProcessEnv = process.env,
): AuthConfig {
  return {
    hcaptchaSecretKey: env.HCAPTCHA_SECRET_KEY?.trim() || undefined,
    googleClientId: env.GOOGLE_CLIENT_ID?.trim() || undefined,
    jwtSecret: env.AUTH_JWT_SECRET?.trim() || undefined,
    jwtIssuer: env.AUTH_JWT_ISSUER?.trim() || 'app-estudantes-api',
    jwtAudience: env.AUTH_JWT_AUDIENCE?.trim() || 'app-estudantes-web',
    accessTokenTtlSeconds: positiveInteger(
      env.AUTH_ACCESS_TOKEN_TTL_SECONDS,
      15 * 60,
    ),
    refreshTokenTtlDays: positiveInteger(env.AUTH_REFRESH_TOKEN_TTL_DAYS, 30),
    googleOnboardingTtlSeconds: positiveInteger(
      env.AUTH_GOOGLE_ONBOARDING_TTL_SECONDS,
      10 * 60,
    ),
    realtimeTicketTtlSeconds: positiveInteger(
      env.AUTH_REALTIME_TICKET_TTL_SECONDS,
      30,
    ),
    termsVersion: env.AUTH_TERMS_VERSION?.trim() || '2026-11-draft-4',
    secureCookies: env.APP_ENV === 'production',
    skipCaptchaOnLocalhost: ['dev', 'development'].includes(env.APP_ENV ?? ''),
    skipMfa: mfaSkipped(env),
    requireEmailVerification:
      env.AUTH_REQUIRE_EMAIL_VERIFICATION === 'true' ||
      env.APP_ENV === 'production',
    mfaEncryptionKey: env.MFA_ENCRYPTION_KEY?.trim() || undefined,
    webauthnOrigins: (env.CORS_ORIGINS ?? 'http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  };
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
