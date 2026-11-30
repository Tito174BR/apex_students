import { defineStore } from 'pinia'
import {
  ApiError,
  api,
  type Flashcard,
  type FlashcardRating,
  type FlashcardSummary,
} from '@/lib/api'

// Flashcards próprios (BR-STUDY-008 a 010). O servidor decide o limite diário do
// plano e agenda as revisões; aqui só se guarda o último estado para mostrar.
export const useFlashcardsStore = defineStore('flashcards', {
  state: () => ({
    items: [] as Flashcard[],
    summary: null as FlashcardSummary | null,
    status: 'idle' as 'idle' | 'loading' | 'ready' | 'error',
    /** Erro da última ação (limite diário, validação…), já em português. */
    error: '',
    saving: false,
  }),

  getters: {
    due: (state) => state.items.filter((card) => new Date(card.dueAt).getTime() <= Date.now()),
    canCreate: (state) => (state.summary ? state.summary.remainingToday > 0 : true),
  },

  actions: {
    async load(): Promise<void> {
      this.status = 'loading'
      try {
        const result = await api.listFlashcards()
        this.items = result.items
        this.summary = result.summary
        this.status = 'ready'
      } catch {
        this.status = 'error'
      }
    },

    async create(input: { front: string; back: string; discipline?: string }): Promise<boolean> {
      this.error = ''
      this.saving = true
      try {
        const result = await api.createFlashcard(input)
        this.items.unshift(result.card)
        this.summary = result.summary
        return true
      } catch (error) {
        this.error =
          error instanceof ApiError && error.status < 500
            ? error.message
            : 'Não foi possível salvar o cartão agora.'
        // O limite diário mudou o saldo mesmo sem criar: reflete na tela.
        if (error instanceof ApiError && error.code?.startsWith('FLASHCARD_')) void this.load()
        return false
      } finally {
        this.saving = false
      }
    },

    async update(
      id: string,
      input: { front: string; back: string; discipline?: string },
    ): Promise<boolean> {
      this.error = ''
      try {
        const card = await api.updateFlashcard(id, input)
        const index = this.items.findIndex((item) => item.id === id)
        if (index >= 0) this.items[index] = card
        return true
      } catch (error) {
        this.error =
          error instanceof ApiError && error.status < 500
            ? error.message
            : 'Não foi possível salvar o cartão agora.'
        return false
      }
    },

    async remove(id: string): Promise<void> {
      this.error = ''
      const index = this.items.findIndex((item) => item.id === id)
      const [removed] = index >= 0 ? this.items.splice(index, 1) : []
      try {
        await api.deleteFlashcard(id)
        if (this.summary) this.summary.total = Math.max(0, this.summary.total - 1)
      } catch {
        if (removed) this.items.splice(index, 0, removed)
        this.error = 'Não foi possível excluir o cartão agora.'
      }
    },

    async review(id: string, rating: FlashcardRating): Promise<boolean> {
      this.error = ''
      try {
        const card = await api.reviewFlashcard(id, rating)
        const index = this.items.findIndex((item) => item.id === id)
        if (index >= 0) this.items[index] = card
        if (this.summary) this.summary.due = this.due.length
        return true
      } catch {
        this.error = 'Não foi possível registrar a revisão agora.'
        return false
      }
    },
  },
})
