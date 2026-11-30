// Seu elo, calculado pelo backend (core/social/rank.ts) a partir do domínio
// de cada assunto (também calculado por ele) e das revisões vencidas.
import { ref } from 'vue'
import { api } from '@/lib/api'
import { useLearningStore } from '@/stores/learning'
import { useSocialStore } from '@/stores/social'
import type { UserRank } from '@/types/api'
import { isPersonalTopicId } from '@/lib/personalTopics'

export function useMyRank() {
  const learning = useLearningStore()
  const rank = ref<UserRank | null>(null)
  const failed = ref(false)

  async function load(): Promise<void> {
    try {
      // Assunto pessoal não conta no rank (BR-PERSONAL-001): só o catálogo.
      const input = {
        masterySum: Object.values(learning.progress)
          .filter((p) => !isPersonalTopicId(p.topicId))
          .reduce((sum, p) => sum + p.mastery, 0),
        overdueReviews: learning.dueReviewIds(new Date()).filter((id) => !isPersonalTopicId(id))
          .length,
      }
      rank.value = await api.getRank(input)
      // Publica o elo no perfil público (outras pessoas veem).
      void useSocialStore().syncRank(input)
      failed.value = false
    } catch {
      rank.value = null
      failed.value = true
    }
  }

  return { rank, failed, load }
}
