import { defineStore } from 'pinia'
import { api } from '@/lib/api'
import type {
  SessionCheckpoint,
  SessionStatus,
  SessionActivity,
  StudyAttempt,
  StudyObjective,
  StudySession,
  StudySignals,
} from '@/types/api'

export const useStudySessionStore = defineStore('study-session', {
  state: () => ({
    current: null as StudySession | null,
    objectives: [] as StudyObjective[],
    activities: [] as SessionActivity[],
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

    async loadObjectives(): Promise<StudyObjective[]> {
      try {
        this.objectives = await api.getStudyObjectives()
        return this.objectives
      } catch {
        this.error = 'Não foi possível carregar seus objetivos.'
        return []
      }
    },

    async start(objectiveId: string): Promise<StudySession | null> {
      this.loading = true
      this.error = ''
      try {
        this.current = await api.startStudySession(objectiveId)
        this.activities = await api.getSessionActivities(this.current.id)
        return this.current
      } catch {
        this.error = 'Não foi possível iniciar a sessão de estudo.'
        return null
      } finally {
        this.loading = false
      }
    },

    async loadActivities(): Promise<SessionActivity[]> {
      if (!this.current) return []
      this.activities = await api.getSessionActivities(this.current.id)
      return this.activities
    },

    async createActivity(input: Parameters<typeof api.createSessionActivity>[1]) {
      if (!this.current) return null
      const activity = await api.createSessionActivity(this.current.id, input)
      this.activities.push(activity)
      return activity
    },

    async generateNextActivity(signals: StudySignals, conceptId?: string) {
      if (!this.current) return null
      const result = await api.generateNextActivity(this.current.id, signals, conceptId)
      this.activities.push(result.activity)
      return result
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
