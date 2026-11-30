import { defineStore } from 'pinia'
import { api, setActiveOrganizationId, type OrganizationMembership } from '@/lib/api'
import { useTutorStore } from '@/stores/tutor'

const PREFERENCE_KEY = 'apex-active-organization'

export const useOrganizationStore = defineStore('organization', {
  state: () => ({
    items: [] as OrganizationMembership[],
    activeId: null as string | null,
    loading: false,
    error: '',
  }),
  getters: {
    active: (state) => state.items.find((item) => item.id === state.activeId) ?? null,
    canWrite(): boolean {
      return this.active?.role !== 'VIEWER'
    },
  },
  actions: {
    async load(): Promise<void> {
      if (this.loading) return
      this.loading = true
      this.error = ''
      try {
        const { items } = await api.listMyOrganizations()
        this.items = items
        let preferred: string | null = null
        try {
          preferred = localStorage.getItem(PREFERENCE_KEY)
        } catch {
          // Preferência local não é fonte de autorização.
        }
        this.select(
          items.some((item) => item.id === preferred) ? preferred! : (items[0]?.id ?? null),
        )
      } catch {
        this.error = 'Não foi possível carregar suas organizações.'
        this.select(null)
      } finally {
        this.loading = false
      }
    },
    select(id: string | null): void {
      if (id && !this.items.some((item) => item.id === id)) return
      const changed = id !== this.activeId
      this.activeId = id
      setActiveOrganizationId(id)
      if (changed) {
        // Conversas do tutor são da organização: troca a lista inteira, não só esvazia.
        const tutor = useTutorStore()
        tutor.reset()
        if (id) void tutor.hydrate()
      }
      try {
        if (id) localStorage.setItem(PREFERENCE_KEY, id)
        else localStorage.removeItem(PREFERENCE_KEY)
      } catch {
        // Preferência local não é obrigatória.
      }
    },
    reset(): void {
      this.items = []
      this.activeId = null
      setActiveOrganizationId(null)
    },
  },
})
