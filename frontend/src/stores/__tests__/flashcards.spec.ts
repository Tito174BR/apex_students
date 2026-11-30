import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { Flashcard, FlashcardSummary } from '@/lib/api'

const mocks = vi.hoisted(() => ({
  listFlashcards: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  createFlashcard: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateFlashcard: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteFlashcard: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  reviewFlashcard: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}))
vi.mock('@/lib/api', () => ({
  api: mocks,
  ApiError: class ApiError extends Error {
    constructor(
      public readonly status: number,
      public readonly code: string | undefined,
      message: string,
    ) {
      super(message)
    }
  },
}))

import { ApiError } from '@/lib/api'
import { useFlashcardsStore } from '../flashcards'

const past = '2026-10-01T10:00:00.000Z'
const future = '2099-01-01T10:00:00.000Z'
const card = (id: string, dueAt = past): Flashcard => ({
  id,
  front: `f${id}`,
  back: `b${id}`,
  topicId: null,
  discipline: null,
  box: 0,
  reviews: 0,
  lapses: 0,
  dueAt,
  lastReviewedAt: null,
  createdAt: past,
})
const summary = (overrides: Partial<FlashcardSummary> = {}): FlashcardSummary => ({
  total: 2,
  due: 1,
  createdToday: 1,
  limitPerDay: 5,
  remainingToday: 4,
  ...overrides,
})

describe('flashcards store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('carrega os cartões e separa os que vencem agora', async () => {
    mocks.listFlashcards.mockResolvedValue({
      items: [card('1'), card('2', future)],
      summary: summary(),
    })
    const store = useFlashcardsStore()
    await store.load()
    expect(store.status).toBe('ready')
    expect(store.due.map((c) => c.id)).toEqual(['1'])
  })

  it('cria o cartão no topo da lista e atualiza o saldo do dia', async () => {
    mocks.listFlashcards.mockResolvedValue({ items: [card('1')], summary: summary() })
    mocks.createFlashcard.mockResolvedValue({
      card: card('9'),
      summary: summary({ createdToday: 2, remainingToday: 3 }),
    })
    const store = useFlashcardsStore()
    await store.load()
    expect(await store.create({ front: 'a', back: 'b' })).toBe(true)
    expect(store.items[0]?.id).toBe('9')
    expect(store.summary?.remainingToday).toBe(3)
  })

  it('no limite diário mostra a mensagem do servidor e recarrega o saldo', async () => {
    mocks.createFlashcard.mockRejectedValue(
      new ApiError(
        429,
        'FLASHCARD_DAILY_LIMIT',
        'Você atingiu o limite de 5 flashcards novos por dia.',
      ),
    )
    mocks.listFlashcards.mockResolvedValue({
      items: [],
      summary: summary({ createdToday: 5, remainingToday: 0 }),
    })
    const store = useFlashcardsStore()
    expect(await store.create({ front: 'a', back: 'b' })).toBe(false)
    expect(store.error).toContain('limite de 5')
    await vi.waitFor(() => expect(store.canCreate).toBe(false))
  })

  it('erro de servidor não vaza detalhe', async () => {
    mocks.createFlashcard.mockRejectedValue(new ApiError(500, undefined, 'stack interna'))
    const store = useFlashcardsStore()
    await store.create({ front: 'a', back: 'b' })
    expect(store.error).toBe('Não foi possível salvar o cartão agora.')
  })

  it('revisar troca o cartão pelo novo agendamento e tira da fila', async () => {
    mocks.listFlashcards.mockResolvedValue({ items: [card('1')], summary: summary() })
    mocks.reviewFlashcard.mockResolvedValue({ ...card('1', future), box: 1, reviews: 1 })
    const store = useFlashcardsStore()
    await store.load()
    expect(await store.review('1', 'GOOD')).toBe(true)
    expect(store.due).toHaveLength(0)
    expect(store.items[0]?.box).toBe(1)
    expect(store.summary?.due).toBe(0)
  })

  it('excluir devolve o cartão à lista se o servidor falhar', async () => {
    mocks.listFlashcards.mockResolvedValue({ items: [card('1'), card('2')], summary: summary() })
    mocks.deleteFlashcard.mockRejectedValue(new Error('offline'))
    const store = useFlashcardsStore()
    await store.load()
    await store.remove('1')
    expect(store.items.map((c) => c.id)).toEqual(['1', '2'])
    expect(store.error).toContain('excluir')
  })

  it('excluir com sucesso tira do total mas não devolve saldo do dia', async () => {
    mocks.listFlashcards.mockResolvedValue({
      items: [card('1')],
      summary: summary({ total: 1, createdToday: 5, remainingToday: 0 }),
    })
    mocks.deleteFlashcard.mockResolvedValue(undefined)
    const store = useFlashcardsStore()
    await store.load()
    await store.remove('1')
    expect(store.summary?.total).toBe(0)
    expect(store.summary?.remainingToday).toBe(0)
  })
})
