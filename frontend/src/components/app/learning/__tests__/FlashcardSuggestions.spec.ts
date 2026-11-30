import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  getLearningAssist: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  createFlashcard: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
}))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: mocks,
}))

import FlashcardSuggestions from '../FlashcardSuggestions.vue'
import { ApiError } from '@/lib/api'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getLearningAssist.mockResolvedValue({
    content: 'P: Pergunta 1?\nR: Resposta 1.\n\nP: Pergunta 2?\nR: Resposta 2.',
  })
})

describe('FlashcardSuggestions', () => {
  it('assunto pessoal manda o id; o aluno desmarca e salva só os escolhidos', async () => {
    mocks.createFlashcard.mockResolvedValue({})
    const wrapper = mount(FlashcardSuggestions, {
      props: { topicId: 'personal:p1', topic: 'Genética', discipline: 'Assunto pessoal' },
    })
    await wrapper.get('[data-testid=flashcard-suggest]').trigger('click')
    await flushPromises()
    expect(mocks.getLearningAssist).toHaveBeenCalledWith({
      kind: 'FLASHCARDS',
      topic: 'Genética',
      discipline: 'Assunto pessoal',
      topicId: 'personal:p1',
    })
    const boxes = wrapper.findAll('input[type=checkbox]')
    expect(boxes).toHaveLength(2)
    await boxes[1]!.setValue(false)
    expect(wrapper.get('[data-testid=flashcard-save]').text()).toBe('Usar 1 cartão')
    // Com cartões na lista o botão de criar some do topo: só "Usar" e o link "Sugerir outros".
    expect(wrapper.find('[data-testid=flashcard-suggest]').exists()).toBe(false)
    expect(wrapper.get('[data-testid=flashcard-suggest-again]').text()).toContain('Sugerir outros')
    await wrapper.get('[data-testid=flashcard-save]').trigger('click')
    await flushPromises()
    expect(mocks.createFlashcard).toHaveBeenCalledTimes(1)
    expect(mocks.createFlashcard).toHaveBeenCalledWith({
      front: 'Pergunta 1?',
      back: 'Resposta 1.',
      discipline: 'Assunto pessoal',
    })
    expect(wrapper.text()).toContain('1 cartão salvo')
  })

  it('assunto do catálogo não manda id; recusa do servidor mantém o cartão e mostra o motivo', async () => {
    mocks.createFlashcard
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new ApiError(429, 'FLASHCARD_LIMIT', 'Limite diário de cartões.'))
    const wrapper = mount(FlashcardSuggestions, {
      props: { topicId: 'matematica:funcoes', topic: 'Funções', discipline: 'Matemática' },
    })
    await wrapper.get('[data-testid=flashcard-suggest]').trigger('click')
    await flushPromises()
    expect(mocks.getLearningAssist.mock.calls[0]![0]).not.toHaveProperty('topicId')
    await wrapper.get('[data-testid=flashcard-save]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toBe('Limite diário de cartões.')
    expect(wrapper.findAll('input[type=checkbox]')).toHaveLength(1)
  })
})
