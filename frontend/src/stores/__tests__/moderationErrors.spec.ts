import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  updateGroupImages: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}))
vi.mock('@/lib/socialApi', () => ({ socialApi: mocks }))

import { ApiError } from '@/lib/api'
import { useGroupsStore } from '../groups'

describe('imagem recusada pela moderação do servidor', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it.each(['IMAGE_REJECTED', 'IMAGE_BLOCKED', 'ACCOUNT_BANNED', 'MODERATION_UNAVAILABLE'])(
    'mostra a mensagem do servidor para %s',
    async (code) => {
      mocks.updateGroupImages.mockRejectedValue(new ApiError(422, code, `Motivo de ${code}`))
      const result = await useGroupsStore().updateGroupImages('g1', { avatarUrl: 'data:x' })
      expect(result).toEqual({ ok: false, error: `Motivo de ${code}` })
    },
  )

  it('outros erros não vazam detalhe do servidor', async () => {
    mocks.updateGroupImages.mockRejectedValue(new ApiError(500, undefined, 'stack interna'))
    const result = await useGroupsStore().updateGroupImages('g1', { coverUrl: null })
    expect(result).toEqual({
      ok: false,
      error: 'Não foi possível salvar a imagem agora. Tente de novo.',
    })
  })
})
