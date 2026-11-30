import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { Flashcard } from '@/lib/api'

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

import FlashcardsView from '../FlashcardsView.vue'

const card: Flashcard = {
  id: '1',
  front: 'O que é proporção?',
  back: 'Igualdade entre duas razões.',
  topicId: null,
  discipline: 'Matemática',
  box: 0,
  reviews: 0,
  lapses: 0,
  dueAt: '2026-10-01T10:00:00.000Z',
  lastReviewedAt: null,
  createdAt: '2026-10-01T10:00:00.000Z',
}
const summary = { total: 1, due: 1, createdToday: 1, limitPerDay: 5, remainingToday: 4 }

async function open() {
  const wrapper = mount(FlashcardsView)
  await flushPromises()
  return wrapper
}

describe('FlashcardsView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    mocks.listFlashcards.mockResolvedValue({ items: [card], summary })
  })

  it('mostra o saldo do dia e o primeiro cartão para revisar', async () => {
    const wrapper = await open()
    expect(wrapper.get('[data-testid="flashcard-quota"]').text()).toContain('1 de 5')
    expect(wrapper.get('[data-testid="review-card"]').text()).toContain('O que é proporção?')
  })

  it('vira o cartão, avalia e manda a nota ao servidor', async () => {
    mocks.reviewFlashcard.mockResolvedValue({
      ...card,
      dueAt: '2099-01-01T00:00:00.000Z',
      box: 1,
    })
    const wrapper = await open()
    await wrapper.get('[data-testid="review-card"] button').trigger('click')
    expect(wrapper.get('[data-testid="review-card"]').text()).toContain(
      'Igualdade entre duas razões.',
    )

    const good = wrapper.findAll('button').find((b) => b.text().startsWith('Bom'))!
    await good.trigger('click')
    await flushPromises()

    expect(mocks.reviewFlashcard).toHaveBeenCalledWith('1', 'GOOD')
    expect(wrapper.text()).toContain('Nenhum cartão para revisar agora')
  })

  it('cria um cartão novo pela aba Meus cartões', async () => {
    mocks.createFlashcard.mockResolvedValue({
      card: { ...card, id: '2', front: 'Nova', back: 'Resposta' },
      summary: { ...summary, total: 2, createdToday: 2, remainingToday: 3 },
    })
    const wrapper = await open()
    await wrapper.findAll('[role="tab"]')[1]!.trigger('click')
    const [front, back] = wrapper.findAll('textarea')
    await front!.setValue('Nova')
    await back!.setValue('Resposta')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(mocks.createFlashcard).toHaveBeenCalledWith({ front: 'Nova', back: 'Resposta' })
    expect(wrapper.get('[data-testid="flashcard-quota"]').text()).toContain('2 de 5')
  })

  it('sem saldo no dia desativa o botão e explica; revisar continua', async () => {
    mocks.listFlashcards.mockResolvedValue({
      items: [card],
      summary: { ...summary, createdToday: 5, remainingToday: 0 },
    })
    const wrapper = await open()
    await wrapper.findAll('[role="tab"]')[1]!.trigger('click')
    const submit = wrapper.get('form button[type="submit"]')
    expect(submit.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Revisar continua liberado')
  })

  describe('treino livre (repetir os cartões que já vi)', () => {
    const seenCard = (id: string, front: string): Flashcard => ({
      ...card,
      id,
      front,
      back: `Resposta de ${front}`,
      reviews: 2,
      box: 1,
      dueAt: '2099-01-01T00:00:00.000Z',
      lastReviewedAt: '2026-10-02T10:00:00.000Z',
    })

    it('sem cartões vencidos, oferece repetir os já vistos; sem nenhum visto, não oferece', async () => {
      mocks.listFlashcards.mockResolvedValue({
        items: [card],
        summary: { ...summary, due: 0 },
      })
      expect((await open()).find('[data-testid=free-start]').exists()).toBe(false)
      mocks.listFlashcards.mockResolvedValue({
        items: [seenCard('a', 'Alfa')],
        summary: { ...summary, due: 0 },
      })
      const wrapper = await open()
      expect(wrapper.get('[data-testid=free-start]').text()).toContain('Repetir os que já vi (1)')
    })

    it('repassa só os vistos, "Errei" volta ao fim da fila, "Lembrei" tira, e nada vai ao servidor', async () => {
      mocks.listFlashcards.mockResolvedValue({
        items: [seenCard('a', 'Alfa'), seenCard('b', 'Beta'), card],
        summary: { ...summary, due: 1 },
      })
      const wrapper = await open()
      await wrapper.get('[data-testid=free-start]').trigger('click')
      expect(wrapper.get('[data-testid=free-banner]').text()).toContain('Não muda o calendário')
      expect(wrapper.text()).toContain('Faltam 2 cartões neste treino')
      const front = () =>
        wrapper.get('[data-testid="review-card"] button[aria-label^="Mostrar"]').text()
      expect(front()).toMatch(/Alfa|Beta/)
      expect(front()).not.toContain('proporção') // o cartão que nunca foi visto fica de fora

      const first = front().includes('Alfa') ? 'Alfa' : 'Beta'
      await wrapper
        .get('[data-testid="review-card"] button[aria-label^="Mostrar"]')
        .trigger('click')
      await wrapper.get('[data-testid=free-again]').trigger('click')
      expect(wrapper.text()).toContain('Faltam 2 cartões')
      expect(front()).not.toContain(first) // o errado foi para o fim

      for (let n = 0; n < 2; n += 1) {
        await wrapper
          .get('[data-testid="review-card"] button[aria-label^="Mostrar"]')
          .trigger('click')
        await wrapper.get('[data-testid=free-got-it]').trigger('click')
      }
      expect(wrapper.text()).toContain('Você repassou todos os cartões deste treino')
      expect(mocks.reviewFlashcard).not.toHaveBeenCalled()

      await wrapper
        .findAll('button')
        .find((b) => b.text() === 'Sair do treino')!
        .trigger('click')
      expect(wrapper.find('[data-testid=free-banner]').exists()).toBe(false)
      expect(wrapper.get('[data-testid="review-card"]').text()).toContain('O que é proporção?')
    })
  })
})
