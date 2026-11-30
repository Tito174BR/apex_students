// Com site key configurada o token faz parte do próprio login/cadastro; não há
// uma verificação separada que possa ser pulada por quem chama a API direto.
// No Vite dev o captcha some: o backend com APP_ENV=development já dispensa o token vindo de localhost.
export const captchaRequired =
  !import.meta.env.DEV && Boolean(import.meta.env.VITE_HCAPTCHA_SITE_KEY)
