import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { HeartsStatus } from '@/lib/api'

const mocks = vi.hoisted(() => ({ getAiHearts: vi.fn<() => Promise<HeartsStatus>>() }))
vi.mock('@/lib/api', () => ({ api: mocks }))

import { useHeartsStore } from '../hearts'

const status = (hearts: number): HeartsStatus => ({
  plan: 'free',
  hearts,
  max: 35,
  renewsAt: '2026-10-26T03:00:00.000Z',
})

describe('hearts store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('carrega o saldo do servidor', async () => {
    mocks.getAiHearts.mockResolvedValue(status(2))
    const hearts = useHeartsStore()
    await hearts.load()
    expect(hearts.status?.hearts).toBe(2)
    expect(hearts.empty).toBe(false)
  })

  it('fica vazio sem nenhum coração e atualiza com a resposta da geração', () => {
    const hearts = useHeartsStore()
    expect(hearts.empty).toBe(false)
    hearts.set(status(0))
    expect(hearts.empty).toBe(true)
    hearts.set(undefined)
    expect(hearts.status?.hearts).toBe(0)
    hearts.set(status(1))
    expect(hearts.empty).toBe(false)
  })

  it('falha em silêncio e mantém o último estado', async () => {
    const hearts = useHeartsStore()
    hearts.set(status(3))
    mocks.getAiHearts.mockRejectedValue(new Error('offline'))
    await hearts.load()
    expect(hearts.status?.hearts).toBe(3)
  })
})
