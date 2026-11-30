import { ref } from 'vue'
import { api } from '@/lib/api'
import { useOnboardingStore } from '@/stores/onboarding'
import type { ProgressSummary } from '@/types/api'

// Resumo de progresso calculado pelo backend (core/study/progress-summary.ts)
// a partir do histórico persistido do usuário autenticado.
// `scope: 'objective'` considera só os assuntos do objetivo ativo (página de
// Progresso); `'all'` soma tudo (perfil).
export function useProgressSummary(days?: number, scope: 'objective' | 'all' = 'all') {
  const onboarding = useOnboardingStore()
  const summary = ref<ProgressSummary | null>(null)
  const loading = ref(true)
  const failed = ref(false)

  async function load(): Promise<void> {
    loading.value = true
    failed.value = false
    try {
      const objectiveId = scope === 'objective' ? persistedObjectiveId() : undefined
      summary.value = await api.getMyProgressSummary({
        now: new Date().toISOString(),
        // getTimezoneOffset é invertido (Brasília = +180); o backend espera -180.
        timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
        ...(days ? { days } : {}),
        ...(objectiveId ? { objectiveId } : {}),
      })
    } catch {
      failed.value = true
    } finally {
      loading.value = false
    }
  }

  function persistedObjectiveId(): string | undefined {
    const id = onboarding.currentObjective?.id
    return id && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id) ? id : undefined
  }

  return { summary, loading, failed, load }
}
