export interface AuthConfig {
  hcaptchaSecretKey?: string;
  googleClientId?: string;
}

export function loadAuthConfig(
  env: NodeJS.ProcessEnv = process.env,
): AuthConfig {
  return {
    hcaptchaSecretKey: env.HCAPTCHA_SECRET_KEY?.trim() || undefined,
    googleClientId: env.GOOGLE_CLIENT_ID?.trim() || undefined,
  };
}
