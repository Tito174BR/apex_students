import { ref } from 'vue'
import { api } from '@/lib/api'
import { useOnboardingStore, type Objective } from '@/stores/onboarding'
import { useLearningStore } from '@/stores/learning'
import type { StarterTopic, StarterTopicsRequest } from '@/types/api'

// Assuntos de início do objetivo. Quem escolhe é o backend
// (core/study/starter-topics.ts); aqui só se pede e se registra no store de
// aprendizagem, pra sidebar/trilha/sessão acharem o assunto depois.
export function planRequest(
  objective: Objective,
  excludedDisciplineIds: string[] = [],
): StarterTopicsRequest {
  return {
    goal: objective.goal,
    // Curso (técnico/faculdade) ou cargo do concurso: o backend usa a grade /
    // o conteúdo programático do foco quando conhece.
    focusId: objective.focusId,
    subjects: objective.subjects,
    subjectTopics: objective.subjectTopics,
    excludedDisciplineIds,
  }
}

export function requestPlanTopics(objective: Objective, excludedDisciplineIds: string[] = []) {
  void excludedDisciplineIds
  const objectiveId = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(objective.id) ? objective.id : undefined
  return api.getMyStudyPlan(objectiveId).then(({ topics }) => ({
    items: topics.map((topic) => ({
      ...topic,
      id: `${topic.disciplineId}:${topic.id}`,
    })),
  }))
}

/** Assuntos de início do objetivo ativo. */
export function usePlanTopics() {
  const onboarding = useOnboardingStore()
  const learning = useLearningStore()
  const topics = ref<StarterTopic[]>([])
  const loading = ref(false)
  const failed = ref(false)

  async function load(): Promise<void> {
    const objective = onboarding.currentObjective
    if (!objective?.configured) return
    loading.value = true
    failed.value = false
    try {
      const response = await requestPlanTopics(objective, onboarding.excludedFor(objective.id))
      topics.value = response.items
      learning.rememberTopics(response.items, objective.id)
    } catch {
      failed.value = true
    } finally {
      loading.value = false
    }
  }

  return { topics, loading, failed, load }
}
