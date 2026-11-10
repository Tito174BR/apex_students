/**
 * Como o estudante instala o app no navegador atual.
 * - prompt: Chrome/Edge/Brave/Opera em Windows, macOS, Linux, ChromeOS e Android (diálogo nativo);
 * - safari-macos: Safari 17+ no macOS (Arquivo › Adicionar ao Dock);
 * - ios: Safari/iPadOS (Compartilhar › Adicionar à Tela de Início);
 * - installed: já roda como app instalado;
 * - unsupported: ex. Firefox desktop, que não instala PWAs.
 */
export type InstallMethod = 'prompt' | 'safari-macos' | 'ios' | 'installed' | 'unsupported'

export interface InstallEnvironment {
  userAgent: string
  maxTouchPoints: number
  standalone: boolean
  canPrompt: boolean
}

export function resolveInstallMethod(env: InstallEnvironment): InstallMethod {
  if (env.standalone) return 'installed'
  if (env.canPrompt) return 'prompt'

  const ua = env.userAgent
  // iPadOS se identifica como Macintosh; o toque o diferencia de um Mac.
  const isIos = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && env.maxTouchPoints > 1)
  if (isIos) return 'ios'

  const isSafari = /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\/|OPR\/|Firefox\//.test(ua)
  if (/Macintosh/.test(ua) && isSafari) return 'safari-macos'

  return 'unsupported'
}
