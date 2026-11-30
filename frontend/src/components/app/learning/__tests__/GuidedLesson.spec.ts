import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  submitStudyChecks: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
}))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: mocks,
}))

import GuidedLesson from '../GuidedLesson.vue'
import { ApiError } from '@/lib/api'
import { useLearningStore } from '@/stores/learning'

const TOPIC = 'personal:p1'
const pages = [1, 2, 3].map((n) => ({
  concept: `Ponto ${n}`,
  title: `Página ${n}: título`,
  content: `Texto da página ${n} sobre o ponto ${n}.`,
  answer: n === 2 ? null : `Resposta esperada ${n}.`,
}))
const checks = [1, 2, 3].map((n) => ({
  id: `c${n}`,
  prompt: `Verificação ${n}?`,
  options: (['A', 'B', 'C', 'D'] as const).map((key) => ({ key, text: `Alt ${key}${n}` })),
}))
const checksResult = {
  summary: { total: 3, correct: 2, wrong: 1, skipped: 0 },
  items: [
    {
      id: 'c1',
      status: 'CORRECT',
      chosenKey: 'A',
      correctKey: 'A',
      concept: 'x',
      explanation: 'Certo 1.',
    },
    {
      id: 'c2',
      status: 'CORRECT',
      chosenKey: 'A',
      correctKey: 'A',
      concept: 'x',
      explanation: 'Certo 2.',
    },
    {
      id: 'c3',
      status: 'WRONG',
      chosenKey: 'B',
      correctKey: 'C',
      concept: 'x',
      explanation: 'Porque C.',
    },
  ],
  weak: ['x'],
  strong: [],
}

function mountLesson(notes: Record<string, string> = {}) {
  const learning = useLearningStore()
  learning.sessions[TOPIC] = { notes } as never
  const wrapper = mount(GuidedLesson, {
    props: {
      topicId: TOPIC,
      stepId: 's1',
      quizId: 'quiz-1',
      pages,
      checks,
      initialResult: null,
    },
  })
  return { wrapper, learning }
}
const type = (wrapper: ReturnType<typeof mountLesson>['wrapper'], text: string) =>
  wrapper.get('#lesson-recall-input').setValue(text)

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  mocks.submitStudyChecks.mockResolvedValue(checksResult)
})

describe('GuidedLesson: aula em páginas com recuperação ativa (BR-STUDY-013)', () => {
  it('começa na página 1, com o tempo da aula, e não deixa seguir sem tentar lembrar', async () => {
    const { wrapper } = mountLesson()
    expect(wrapper.text()).toContain('Página 1 de 3')
    expect(wrapper.text()).toMatch(/aula de cerca de \d+ min/)
    expect(wrapper.get('[data-testid=lesson-page-content]').text()).toContain('Texto da página 1')
    expect(wrapper.find('[data-testid=lesson-answer]').exists()).toBe(false)
    expect(wrapper.get('[data-testid=lesson-next]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid=lesson-prev]').attributes('disabled')).toBeDefined()
    // Poucas letras não liberam a resposta.
    await type(wrapper, 'não sei')
    expect(wrapper.get('[data-testid=lesson-reveal]').attributes('disabled')).toBeDefined()
  })

  it('escrever de memória libera a resposta, e só então o botão Seguir', async () => {
    const { wrapper } = mountLesson()
    await type(wrapper, 'acho que é o ponto central da aula')
    await wrapper.get('[data-testid=lesson-reveal]').trigger('click')
    expect(wrapper.get('[data-testid=lesson-answer]').text()).toContain('Resposta esperada 1.')
    expect(wrapper.get('[data-testid=lesson-next]').attributes('disabled')).toBeUndefined()
    await wrapper.get('[data-testid=lesson-next]').trigger('click')
    expect(wrapper.text()).toContain('Página 2 de 3')
  })

  it('tutor ao lado do "Mostrar a resposta" e bandeira para reportar a resposta da IA', async () => {
    const { useTutorStore } = await import('@/stores/tutor')
    const tutor = useTutorStore()
    const open = vi.spyOn(tutor, 'openWithDraft').mockImplementation(() => undefined)
    const { wrapper } = mountLesson()
    await wrapper.get('[data-testid=lesson-ask-tutor]').trigger('click')
    expect(open.mock.calls[0]![0]).toContain('Página 1: título')
    await type(wrapper, 'acho que é o ponto central da aula')
    await wrapper.get('[data-testid=lesson-reveal]').trigger('click')
    await wrapper.get('[data-testid=lesson-ask-tutor]').trigger('click')
    expect(open.mock.calls[1]![0]).toContain('Resposta esperada 1.')
    await wrapper.get('[data-testid=lesson-report-answer]').trigger('click')
    expect(wrapper.emitted('report')).toEqual([[0, 'acho que é o ponto central da aula']])
  })

  it('página sem resposta não trava, Voltar mantém o que já foi liberado', async () => {
    const { wrapper } = mountLesson()
    await type(wrapper, 'lembro bastante do ponto um')
    await wrapper.get('[data-testid=lesson-reveal]').trigger('click')
    await wrapper.get('[data-testid=lesson-next]').trigger('click')
    // Página 2 não tem "pare e pense" com resposta.
    expect(wrapper.find('[data-testid=lesson-recall]').exists()).toBe(false)
    expect(wrapper.get('[data-testid=lesson-next]').attributes('disabled')).toBeUndefined()
    await wrapper.get('[data-testid=lesson-prev]').trigger('click')
    expect(wrapper.text()).toContain('Página 1 de 3')
    expect(wrapper.find('[data-testid=lesson-answer]').exists()).toBe(true)
    expect(wrapper.get('[data-testid=lesson-next]').attributes('disabled')).toBeUndefined()
  })

  it('na última página o botão leva às 3 perguntas, e o resultado só sai com todas respondidas', async () => {
    const { wrapper } = mountLesson({ 's1:page': '2' })
    expect(wrapper.text()).toContain('Página 3 de 3')
    expect(wrapper.get('[data-testid=lesson-next]').text()).toContain('Ir para as 3 perguntas')
    await type(wrapper, 'a resposta da última página que eu lembro')
    await wrapper.get('[data-testid=lesson-reveal]').trigger('click')
    await wrapper.get('[data-testid=lesson-next]').trigger('click')

    expect(wrapper.get('[data-testid=lesson-checks]').text()).toContain('3 perguntas para fixar')
    const submit = wrapper.get('[data-testid=lesson-checks-submit]')
    expect(submit.attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid=lesson-check-c1] input[value=A]').setValue(true)
    await wrapper.get('[data-testid=lesson-check-c2] input[value=A]').setValue(true)
    expect(submit.attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid=lesson-check-c3] input[value=B]').setValue(true)
    expect(submit.attributes('disabled')).toBeUndefined()
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(mocks.submitStudyChecks).toHaveBeenCalledWith('quiz-1', { c1: 'A', c2: 'A', c3: 'B' })
    const text = wrapper.get('[data-testid=lesson-checks-result]').text()
    expect(text).toContain('Você acertou 2 de 3')
    expect(text).toContain('Porque C.')
  })

  it('concluir o estudo grava o sinal que libera a etapa e avisa quem está em volta', async () => {
    const { wrapper, learning } = mountLesson({ 's1:page': '2' })
    expect(learning.sessions[TOPIC]!.notes['s1:done']).toBeUndefined()
    await type(wrapper, 'a resposta da última página que eu lembro')
    await wrapper.get('[data-testid=lesson-reveal]').trigger('click')
    await wrapper.get('[data-testid=lesson-next]').trigger('click')
    for (const id of ['c1', 'c2', 'c3'])
      await wrapper.get(`[data-testid=lesson-check-${id}] input[value=SKIP]`).setValue(true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    await wrapper.get('[data-testid=lesson-finish]').trigger('click')

    expect(learning.sessions[TOPIC]!.notes['s1:done']).toBe('1')
    expect(wrapper.emitted('done')).toHaveLength(1)
    expect(wrapper.get('[data-testid=lesson-done]').text()).toContain('Estudo guiado concluído')
  })

  it('erro ao corrigir mostra a mensagem do servidor e mantém as respostas', async () => {
    mocks.submitStudyChecks.mockRejectedValueOnce(
      new ApiError(400, undefined, 'Resposta inválida.'),
    )
    const { wrapper } = mountLesson({ 's1:page': '2' })
    await type(wrapper, 'a resposta da última página que eu lembro')
    await wrapper.get('[data-testid=lesson-reveal]').trigger('click')
    await wrapper.get('[data-testid=lesson-next]').trigger('click')
    for (const id of ['c1', 'c2', 'c3'])
      await wrapper.get(`[data-testid=lesson-check-${id}] input[value=A]`).setValue(true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toContain('Resposta inválida.')
    expect(wrapper.find('[data-testid=lesson-finish]').exists()).toBe(false)
    expect(wrapper.find('[data-testid=lesson-checks-submit]').exists()).toBe(true)
  })

  it('recarregar a página retoma a aula onde parou e a conclusão já feita', () => {
    const resumed = mountLesson({ 's1:page': '1', 's1:revealed:1': '1' })
    expect(resumed.wrapper.text()).toContain('Página 2 de 3')
    expect(mountLesson({ 's1:done': '1' }).wrapper.find('[data-testid=lesson-done]').exists()).toBe(
      true,
    )
  })
})
