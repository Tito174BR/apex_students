import { describe, expect, it } from 'vitest'
import { resolveInstallMethod, type InstallEnvironment } from '../pwaInstall'

const UA = {
  chromeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  edgeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0',
  chromeMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  safariMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  firefoxLinux: 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
  firefoxMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0',
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
}

function env(overrides: Partial<InstallEnvironment>): InstallEnvironment {
  return { userAgent: '', maxTouchPoints: 0, standalone: false, canPrompt: false, ...overrides }
}

describe('resolveInstallMethod', () => {
  it('não oferece instalação quando já roda instalado', () => {
    expect(resolveInstallMethod(env({ userAgent: UA.chromeWindows, standalone: true }))).toBe(
      'installed',
    )
  })

  it.each([UA.chromeWindows, UA.edgeWindows, UA.chromeMac])(
    'usa o diálogo nativo quando o navegador o disponibiliza (%s)',
    (userAgent) => {
      expect(resolveInstallMethod(env({ userAgent, canPrompt: true }))).toBe('prompt')
    },
  )

  it('orienta Adicionar ao Dock no Safari do macOS', () => {
    expect(resolveInstallMethod(env({ userAgent: UA.safariMac }))).toBe('safari-macos')
  })

  it('orienta Tela de Início no iPhone e no iPad (que se identifica como Mac)', () => {
    expect(resolveInstallMethod(env({ userAgent: UA.iphone, maxTouchPoints: 5 }))).toBe('ios')
    expect(resolveInstallMethod(env({ userAgent: UA.safariMac, maxTouchPoints: 5 }))).toBe('ios')
  })

  it.each([UA.firefoxLinux, UA.firefoxMac, UA.chromeMac])(
    'esconde a instalação sem suporte ou antes do diálogo nativo ficar pronto (%s)',
    (userAgent) => {
      expect(resolveInstallMethod(env({ userAgent }))).toBe('unsupported')
    },
  )
})
