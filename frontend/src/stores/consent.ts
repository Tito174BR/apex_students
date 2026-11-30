import { defineStore } from 'pinia'
import { COOKIE_POLICY_VERSION } from '@/lib/legal'

// 'all' = essenciais + terceiros (hoje: login com Google). É o que o aviso "Entendi" grava: usar o
// sistema é concordar; "essential" só vem de quem restringe depois, nas Configurações;
// 'essential' = só o necessário pro app funcionar (sessão, tema, hCaptcha) e o VLibras, que é
// recurso de acessibilidade e carrega sempre (listado como essencial na política de cookies).
export type CookieChoice = 'all' | 'essential'

interface PersistedConsent {
  choice: CookieChoice
  version: string
  decidedAt: string
}

const STORAGE_KEY = 'apex-student-cookie-consent'

export const useConsentStore = defineStore('consent', {
  state: () => ({
    choice: null as CookieChoice | null,
    version: null as string | null,
    decidedAt: null as string | null,
    // Reabre o banner pra revisar a escolha mesmo depois de decidido.
    preferencesOpen: false,
  }),
  getters: {
    // Sem decisão, ou decisão tomada sobre uma versão antiga da política.
    needsDecision: (state) => state.choice === null || state.version !== COOKIE_POLICY_VERSION,
    bannerVisible(): boolean {
      return this.needsDecision || this.preferencesOpen
    },
    // Enquanto não houver decisão válida, nada de terceiros carrega.
    allowsThirdParty(): boolean {
      return !this.needsDecision && this.choice === 'all'
    },
  },
  actions: {
    hydrate(): void {
      try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (!raw) return
        const parsed = JSON.parse(raw) as Partial<PersistedConsent>
        if (parsed.choice !== 'all' && parsed.choice !== 'essential') return
        this.choice = parsed.choice
        this.version = parsed.version ?? null
        this.decidedAt = parsed.decidedAt ?? null
      } catch {
        // consentimento corrompido = perguntar de novo
      }
    },

    decide(choice: CookieChoice): void {
      this.choice = choice
      this.version = COOKIE_POLICY_VERSION
      this.decidedAt = new Date().toISOString()
      this.preferencesOpen = false
      try {
        const payload: PersistedConsent = {
          choice,
          version: this.version,
          decidedAt: this.decidedAt,
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
      } catch {
        // ignora se localStorage não estiver disponível
      }
    },

    openPreferences(): void {
      this.preferencesOpen = true
    },
  },
})
