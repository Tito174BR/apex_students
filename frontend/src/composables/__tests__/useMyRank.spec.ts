import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const { getRank, syncRank } = vi.hoisted(() => ({
  getRank: vi.fn<(input: unknown) => Promise<unknown>>(),
  syncRank: vi.fn<() => void>(),
}))
vi.mock('@/lib/api', () => ({ api: { getRank } }))
vi.mock('@/stores/social', () => ({ useSocialStore: () => ({ syncRank }) }))

import { useMyRank } from '../useMyRank'
import { useLearningStore } from '@/stores/learning'

const progress = (topicId: string, mastery: number, nextReviewAt: string | null) => ({
  topicId,
  status: 'LEARNING' as const,
  mastery,
  sessions: 1,
  reviewStage: 1,
  lastStudiedAt: null,
  nextReviewAt,
})

describe('useMyRank', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    getRank.mockReset().mockResolvedValue({})
  })

  it('assunto pessoal não entra no domínio nem nas revisões do rank (BR-PERSONAL-001)', async () => {
    const learning = useLearningStore()
    const past = '2020-01-01T00:00:00Z'
    learning.progress = {
      'matematica:funcoes': progress('matematica:funcoes', 0.5, past),
      'personal:p1': progress('personal:p1', 0.9, past),
    }
    await useMyRank().load()
    expect(getRank).toHaveBeenCalledWith({ masterySum: 0.5, overdueReviews: 1 })
  })
})
