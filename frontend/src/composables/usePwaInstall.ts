import { computed, ref } from 'vue'
import { resolveInstallMethod } from '@/lib/pwaInstall'

// Evento só existe em navegadores Chromium e não está no lib.dom do TypeScript.
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const deferredPrompt = ref<BeforeInstallPromptEvent | null>(null)
const installed = ref(false)

// matchMedia falta em navegadores antigos e no jsdom dos testes.
const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone), (display-mode: window-controls-overlay)')
    .matches === true || (navigator as Navigator & { standalone?: boolean }).standalone === true

// Registrado no carregamento do módulo: o evento pode disparar antes de o header montar.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt.value = event as BeforeInstallPromptEvent
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt.value = null
    installed.value = true
  })
}

export function usePwaInstall() {
  const method = computed(() =>
    resolveInstallMethod({
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints,
      standalone: installed.value || isStandalone(),
      canPrompt: deferredPrompt.value !== null,
    }),
  )

  async function promptInstall(): Promise<boolean> {
    const event = deferredPrompt.value
    if (!event) return false
    await event.prompt()
    const { outcome } = await event.userChoice
    // O mesmo evento não pode ser reutilizado após o diálogo.
    deferredPrompt.value = null
    return outcome === 'accepted'
  }

  return { method, promptInstall }
}
