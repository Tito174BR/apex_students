import { defineStore } from 'pinia'
import { api } from '@/lib/api'
import { LEGAL_DOCUMENTS, TERMS_VERSION, parseTermsBody, type LegalDocument } from '@/lib/legal'

interface CurrentTerms {
  version: string
  body: string
  summary: string
  publishedAt: string
}

// Termos vigentes publicados pelo painel (BR-TERMS-001). Sem versão publicada (ou sem rede), vale o
// texto que vai junto do app.
export const useLegalStore = defineStore('legal', {
  state: () => ({ current: null as CurrentTerms | null, loaded: false }),
  getters: {
    version: (state) => state.current?.version ?? TERMS_VERSION,
    termsDocument(state): LegalDocument {
      const sections = state.current ? parseTermsBody(state.current.body) : []
      return sections.length
        ? { id: 'terms', title: 'Termos de Uso', sections }
        : LEGAL_DOCUMENTS.terms
    },
  },
  actions: {
    async load(force = false): Promise<void> {
      if (this.loaded && !force) return
      try {
        this.current = (await api.getCurrentTerms()).current
      } catch {
        // mantém o que já tinha
      }
      this.loaded = true
    },
    async accept(): Promise<string> {
      return (await api.acceptTerms()).version
    },
  },
})
