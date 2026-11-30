import { defineStore } from 'pinia'
import { api, type HeartsStatus } from '@/lib/api'

// Corações das questões geradas por IA (BR-AI-008). O servidor decide o saldo e
// quando volta o próximo; aqui só se guarda o último estado para mostrar.
export const useHeartsStore = defineStore('hearts', {
  state: () => ({
    status: null as HeartsStatus | null,
  }),

  getters: {
    empty: (state) => state.status !== null && state.status.hearts < 1,
  },

  actions: {
    set(status: HeartsStatus | undefined | null): void {
      if (status) this.status = status
    },

    /** Falha em silêncio: sem o saldo o selo só não aparece; o servidor ainda aplica a regra. */
    async load(): Promise<void> {
      try {
        this.status = await api.getAiHearts()
      } catch {
        // Mantém o último estado conhecido.
      }
    },
  },
})
