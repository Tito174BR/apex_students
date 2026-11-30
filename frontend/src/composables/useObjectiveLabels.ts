import { watch } from 'vue'
import { useOnboardingStore, type Objective } from '@/stores/onboarding'
import { onboardingCatalog } from '@/lib/onboardingCatalog'
import type { CatalogOption } from '@/types/api'

// Objetivos migrados (ou vindos do onboarding) guardam só o id do foco; o
// nome do curso/concurso/prova vem do catálogo do backend e fica salvo no
// próprio objetivo pra não buscar de novo.
function catalogFor(objective: Objective): Promise<CatalogOption[]> | null {
  switch (objective.goal) {
    case 'tecnico':
      return onboardingCatalog.courses('tecnico')
    case 'faculdade-pos':
      return onboardingCatalog.courses('superior')
    case 'concurso':
      return onboardingCatalog.concursoGrades()
    case 'vestibular':
      return onboardingCatalog.examTargets('vestibular')
    default:
      return null
  }
}

export function useObjectiveLabels(): void {
  const onboarding = useOnboardingStore()

  watch(
    () => onboarding.objectives.filter((o) => o.focusId && !o.focusLabel).map((o) => o.id),
    async (missing) => {
      for (const id of missing) {
        const objective = onboarding.objectives.find((o) => o.id === id)
        const request = objective && catalogFor(objective)
        if (!objective || !request) continue
        try {
          const label = (await request).find((c) => c.id === objective.focusId)?.label
          if (label) onboarding.setFocusLabel(id, label)
        } catch {
          // sem catálogo agora: mostra o nome do tipo e tenta na próxima vez
        }
      }
    },
    { immediate: true },
  )
}
