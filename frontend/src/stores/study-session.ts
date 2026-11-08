import { defineStore } from 'pinia'
import { api } from '@/lib/api'
import type { SessionCheckpoint, SessionStatus, StudyAttempt, StudySession } from '@/types/api'

export const useStudySessionStore = defineStore('study-session', {
  state: () => ({
    current: null as StudySession | null,
    loading: false,
    error: '',
  }),
  actions: {
    async loadCurrent(): Promise<StudySession | null> {
      this.loading = true
      this.error = ''
      try {
        this.current = await api.getCurrentStudySession()
        return this.current
      } catch {
        this.error = 'Não foi possível carregar sua sessão de estudo.'
        return null
      } finally {
        this.loading = false
      }
    },

    async start(objectiveId: string): Promise<StudySession | null> {
      this.loading = true
      this.error = ''
      try {
        this.current = await api.startStudySession(objectiveId)
        return this.current
      } catch {
        this.error = 'Não foi possível iniciar a sessão de estudo.'
        return null
      } finally {
        this.loading = false
      }
    },

    async checkpoint(state: Record<string, unknown>): Promise<SessionCheckpoint | null> {
      if (!this.current) return null
      return api.saveSessionCheckpoint(this.current.id, state)
    },

    async recordAttempt(
      activityId: string,
      input: Parameters<typeof api.recordStudyAttempt>[2],
    ): Promise<StudyAttempt | null> {
      if (!this.current) return null
      return api.recordStudyAttempt(this.current.id, activityId, input)
    },

    async transition(to: SessionStatus): Promise<StudySession | null> {
      if (!this.current) return null
      this.current = await api.transitionStudySession(this.current.id, to)
      return this.current
    },
  },
})
