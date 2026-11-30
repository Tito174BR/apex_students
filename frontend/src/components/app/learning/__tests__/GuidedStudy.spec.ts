import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  createStudyQuiz: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  getStudyQuiz: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  submitStudyAnswers: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  getStudyLesson: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  reportStudyQuestion: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
}))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: mocks,
}))

import GuidedStudy from '../GuidedStudy.vue'
import { ApiError } from '@/lib/api'
import { useLearningStore, type ActiveSession } from '@/stores/learning'

const TOPIC = 'personal:p1'
const props = {
  topicId: TOPIC,
  stepId: 's1',
  topic: { id: TOPIC, topic: 'Rancher: clusters', discipline: 'Assunto pessoal' },
}
const questions = [1, 2].map((n) => ({
  id: `q${n}`,
  prompt: `Pergunta ${n} do Rancher?`,
  options: ['A', 'B', 'C', 'D'].map((key) => ({ key, text: `Alternativa ${key}${n}` })),
}))
const result = {
  summary: { total: 2, correct: 1, wrong: 1, skipped: 0 },
  items: [
    {
      id: 'q1',
      status: 'CORRECT',
      chosenKey: 'A',
      correctKey: 'A',
      concept: 'Clusters',
      explanation: 'Porque sim.',
    },
    {
      id: 'q2',
      status: 'WRONG',
      chosenKey: 'B',
      correctKey: 'C',
      concept: 'RBAC',
      explanation: 'Porque RBAC.',
    },
  ],
  weak: ['RBAC'],
  strong: ['Clusters'],
}

function mountStep() {
  const learning = useLearningStore()
  learning.sessions[TOPIC] = {
    notes: {},
    total: 0,
    correct: 0,
    guessed: 0,
    errors: [],
  } as unknown as ActiveSession
  return { wrapper: mount(GuidedStudy, { props }), learning }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  mocks.createStudyQuiz.mockResolvedValue({ id: 'quiz-1', topic: 'Rancher', questions })
  mocks.submitStudyAnswers.mockResolvedValue(result)
  mocks.getStudyLesson.mockResolvedValue({ content: '## Para reforçar\nRBAC controla acesso.' })
  mocks.reportStudyQuestion.mockResolvedValue({ ok: true })
})

describe('GuidedStudy em modo prática (etapa de questões)', () => {
  function mountPractice() {
    const learning = useLearningStore()
    learning.sessions[TOPIC] = {
      notes: {},
      total: 0,
      correct: 0,
      guessed: 0,
      errors: [],
    } as unknown as ActiveSession
    return {
      wrapper: mount(GuidedStudy, { props: { ...props, stepId: '3-questions', practice: true } }),
      learning,
    }
  }

  const reviewPages = {
    pages: [
      {
        concept: 'RBAC',
        title: 'Revisão de RBAC',
        content: 'Conteúdo da revisão.',
        answer: 'Porque RBAC.',
      },
    ],
    checks: [],
    checksResult: null,
  }

  it('responde, marca chute, corrige no servidor, alimenta placar e caderno e abre a revisão rápida', async () => {
    mocks.submitStudyAnswers.mockResolvedValue({
      ...result,
      summary: { total: 2, correct: 1, wrong: 1, skipped: 0 },
    })
    mocks.getStudyLesson.mockResolvedValue(reviewPages)
    const { wrapper, learning } = mountPractice()
    expect(wrapper.text()).toContain('Hora de praticar')
    await wrapper.get('[data-testid=guided-start]').trigger('click')
    await flushPromises()
    expect(mocks.createStudyQuiz).toHaveBeenCalledWith(expect.anything(), true)
    await wrapper.get('[data-testid=guided-question-q1] input[value=A]').setValue(true)
    // "Chute" fica ao lado do "Reportar" (botão alternável).
    await wrapper.get('[data-testid=guided-guess-q1]').trigger('click')
    expect(wrapper.get('[data-testid=guided-guess-q1]').attributes('aria-pressed')).toBe('true')
    await wrapper.get('[data-testid=guided-question-q2] input[value=B]').setValue(true)
    await wrapper.get('[data-testid=guided-submit]').trigger('submit')
    await flushPromises()

    expect(mocks.getStudyLesson).toHaveBeenCalledWith('quiz-1', true)
    // A correção mostra a alternativa marcada (e o chute).
    expect(wrapper.get('[data-testid=guided-chosen-q2]').text()).toMatch(/Sua resposta:\s*B\)/)
    expect(wrapper.get('[data-testid=guided-chosen-q1]').text()).toMatch(/Sua resposta:\s*A\)/)
    const lesson = wrapper.get('[data-testid=guided-lesson]')
    expect(lesson.text()).toContain('Revisão rápida dos seus erros')
    expect(lesson.text()).toContain('Conteúdo da revisão.')
    // Revisão de uma página só: o botão da última página conclui, sem perguntas finais.
    expect(lesson.get('[data-testid=lesson-next]').text()).toContain('Concluir a revisão')
    expect(lesson.find('[data-testid=lesson-checks]').exists()).toBe(false)
    expect(wrapper.get('[data-testid=practice-note]').text()).toContain('caderno de erros')
    const session = learning.sessions[TOPIC]!
    expect(session).toMatchObject({ total: 2, correct: 1, guessed: 1 })
    expect(session.errors.map((e) => [e.question, e.answeredCorrectly ?? false])).toEqual([
      ['Pergunta 2 do Rancher?', false],
      ['Pergunta 1 do Rancher?', true],
    ])
    expect(session.errors[0]!.rule).toBe('Porque RBAC.')
    // A resposta dada e a certa vão separadas, para a correção ativa mostrar as duas.
    expect(session.errors[0]!.correctAnswer).toMatch(/^C\) /)
    expect(session.errors[0]!.given).toMatch(/^B\) /)
  })

  it('sem erros no bloco não há revisão para pedir', async () => {
    mocks.submitStudyAnswers.mockResolvedValue({
      ...result,
      summary: { total: 2, correct: 2, wrong: 0, skipped: 0 },
      weak: [],
      strong: ['Clusters', 'RBAC'],
    })
    const { wrapper } = mountPractice()
    await wrapper.get('[data-testid=guided-start]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid=guided-question-q1] input[value=A]').setValue(true)
    await wrapper.get('[data-testid=guided-question-q2] input[value=C]').setValue(true)
    await wrapper.get('[data-testid=guided-submit]').trigger('submit')
    await flushPromises()
    expect(mocks.getStudyLesson).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid=guided-lesson]').exists()).toBe(false)
  })

  it('recarregar a tela com o bloco já corrigido não soma ao placar de novo', async () => {
    mocks.getStudyQuiz.mockResolvedValue({ id: 'quiz-1', topic: 'Rancher', questions, result })
    mocks.getStudyLesson.mockResolvedValue(reviewPages)
    const learning = useLearningStore()
    learning.sessions[TOPIC] = {
      notes: { '3-questions:quiz': 'quiz-1', '3-questions:scored': '1' },
      total: 2,
      correct: 1,
      guessed: 0,
      errors: [],
    } as unknown as ActiveSession
    const wrapper = mount(GuidedStudy, {
      props: { ...props, stepId: '3-questions', practice: true },
    })
    await flushPromises()
    expect(wrapper.find('[data-testid=guided-result]').exists()).toBe(true)
    expect(learning.sessions[TOPIC]!.total).toBe(2)
  })
})

describe('correção ativa e caderno de erros partem do que o servidor corrigiu', () => {
  it('o questionário do estudo guiado também alimenta o placar e o caderno', async () => {
    const { wrapper, learning } = mountStep()
    await wrapper.get('[data-testid=guided-start]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid=guided-question-q1] input[value=A]').setValue(true)
    await wrapper.get('[data-testid=guided-question-q2] input[value=SKIP]').setValue(true)
    await wrapper.get('[data-testid=guided-submit]').trigger('submit')
    await flushPromises()
    const session = learning.sessions[TOPIC]!
    expect(session).toMatchObject({ total: 2, correct: 1 })
    expect(session.errors.map((e) => e.question)).toEqual(['Pergunta 2 do Rancher?'])
    expect(session.errors[0]!.rule).toBe('Porque RBAC.')
    // A resposta dada e a certa vão separadas, para a correção ativa mostrar as duas.
    expect(session.errors[0]!.correctAnswer).toMatch(/^C\) /)
    expect(session.errors[0]!.given).toMatch(/^B\) /)
  })

  it('sessão que já tinha respondido antes (sem placar) é reconstruída do que está no servidor', async () => {
    mocks.getStudyQuiz.mockResolvedValue({ id: 'quiz-1', topic: 'Rancher', questions, result })
    const learning = useLearningStore()
    learning.sessions[TOPIC] = {
      notes: { 's1:quiz': 'quiz-1' },
      total: 0,
      correct: 0,
      guessed: 0,
      errors: [],
    } as unknown as ActiveSession
    mount(GuidedStudy, { props })
    await flushPromises()
    const session = learning.sessions[TOPIC]!
    expect(session).toMatchObject({ total: 2, correct: 1 })
    expect(session.errors).toHaveLength(1)
    expect(session.errors[0]!.question).toBe('Pergunta 2 do Rancher?')
    // Reabrir de novo não soma outra vez.
    mount(GuidedStudy, { props })
    await flushPromises()
    expect(learning.sessions[TOPIC]!.total).toBe(2)
  })
})

describe('GuidedStudy na 2ª sessão (sem questionário inicial)', () => {
  const lessonPages = {
    pages: [
      { concept: 'RBAC', title: 'RBAC na prática', content: 'Conteúdo do RBAC.', answer: 'R.' },
    ],
    checks: [{ id: 'c1', prompt: 'Pergunta final?', options: [{ key: 'A', text: 'x' }] }],
    checksResult: null,
  }
  const fresh = () => {
    const learning = useLearningStore()
    learning.sessions[TOPIC] = {
      notes: {},
      total: 0,
      correct: 0,
      guessed: 0,
      errors: [],
    } as unknown as ActiveSession
    return learning
  }

  it('vai direto ao conteúdo, com o foco vindo do aquecimento, sem criar questionário nem somar ao placar', async () => {
    fresh()
    mocks.getStudyQuiz.mockResolvedValue({ id: 'warm-1', topic: 'Rancher', questions, result })
    mocks.getStudyLesson.mockResolvedValue(lessonPages)
    const wrapper = mount(GuidedStudy, { props: { ...props, followQuizId: 'warm-1' } })
    await flushPromises()
    expect(mocks.createStudyQuiz).not.toHaveBeenCalled()
    expect(mocks.getStudyLesson).toHaveBeenCalledWith('warm-1', false)
    expect(wrapper.find('[data-testid=guided-start]').exists()).toBe(false)
    expect(wrapper.find('[data-testid=guided-result]').exists()).toBe(false)
    expect(wrapper.get('[data-testid=guided-focus]').text()).toContain('RBAC')
    expect(wrapper.get('[data-testid=guided-lesson]').text()).toContain(
      'Conteúdo novo, com foco no que você errou',
    )
    expect(wrapper.get('[data-testid=guided-lesson]').text()).toContain('Conteúdo do RBAC.')
    expect(useLearningStore().sessions[TOPIC]!.total).toBe(0) // o aquecimento já foi contado
  })

  it('aquecimento ainda sem respostas: segue o fluxo normal, com o questionário inicial', async () => {
    fresh()
    mocks.getStudyQuiz.mockResolvedValue({
      id: 'warm-1',
      topic: 'Rancher',
      questions,
      result: null,
    })
    const wrapper = mount(GuidedStudy, { props: { ...props, followQuizId: 'warm-1' } })
    await flushPromises()
    expect(wrapper.find('[data-testid=guided-start]').exists()).toBe(true)
    expect(mocks.getStudyLesson).not.toHaveBeenCalled()
  })

  it('na 1ª sessão (sem aquecimento) o questionário inicial continua', async () => {
    fresh()
    const wrapper = mount(GuidedStudy, { props })
    await flushPromises()
    expect(wrapper.text()).toContain('Vamos ver o que você já sabe')
  })
})

describe('GuidedStudy no aquecimento (recall)', () => {
  it('mesmo com erros não pede a revisão rápida, mas alimenta placar e caderno', async () => {
    mocks.submitStudyAnswers.mockResolvedValue({
      ...result,
      summary: { total: 2, correct: 1, wrong: 1, skipped: 0 },
    })
    const learning = useLearningStore()
    learning.sessions[TOPIC] = {
      notes: {},
      total: 0,
      correct: 0,
      guessed: 0,
      errors: [],
    } as unknown as ActiveSession
    const wrapper = mount(GuidedStudy, {
      props: { ...props, stepId: '1-recall', practice: true, recall: true },
    })
    expect(wrapper.text()).toContain('O que ficou da última vez?')
    await wrapper.get('[data-testid=guided-start]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid=guided-question-q1] input[value=A]').setValue(true)
    await wrapper.get('[data-testid=guided-question-q2] input[value=B]').setValue(true)
    await wrapper.get('[data-testid=guided-submit]').trigger('submit')
    await flushPromises()
    expect(mocks.getStudyLesson).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid=guided-lesson]').exists()).toBe(false)
    expect(learning.sessions[TOPIC]!.errors).toHaveLength(1)
  })
})

describe('GuidedStudy (BR-STUDY-013)', () => {
  it('questionário → resultado → aula focada no que errou', async () => {
    const { wrapper } = mountStep()
    expect(wrapper.text()).toContain('Rancher: clusters')
    let release!: (value: unknown) => void
    mocks.createStudyQuiz.mockReturnValue(new Promise((resolve) => (release = resolve)))
    await wrapper.get('[data-testid=guided-start]').trigger('click')
    // Esqueleto enquanto a IA monta o questionário.
    expect(wrapper.find('[data-testid=guided-generating]').exists()).toBe(true)
    release({ id: 'quiz-1', topic: 'Rancher', questions })
    await flushPromises()
    expect(wrapper.text()).toContain('Pergunta 1 do Rancher?')
    expect(wrapper.get('[data-testid=guided-submit]').attributes('disabled')).toBeDefined()

    await wrapper.get('[data-testid=guided-question-q1] input[value=A]').setValue(true)
    await wrapper.get('[data-testid=guided-question-q2] input[value=SKIP]').setValue(true)
    expect(wrapper.text()).toContain('2 de 2 respondidas')
    await wrapper.get('[data-testid=guided-submit]').trigger('submit')
    await flushPromises()

    expect(mocks.submitStudyAnswers).toHaveBeenCalledWith('quiz-1', { q1: 'A', q2: 'SKIP' })
    const text = wrapper.get('[data-testid=guided-result]').text()
    expect(text).toContain('Você acertou 1 de 2')
    expect(text).toContain('RBAC')
    expect(mocks.getStudyLesson).toHaveBeenCalledWith('quiz-1', false)
    expect(wrapper.get('[data-testid=guided-lesson]').text()).toContain('RBAC controla acesso.')
  })

  it('aula mostra o esqueleto enquanto gera e o erro com "Tentar de novo"', async () => {
    mocks.getStudyLesson.mockRejectedValueOnce(new ApiError(502, undefined, 'IA fora do ar.'))
    const { wrapper } = mountStep()
    await wrapper.get('[data-testid=guided-start]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid=guided-question-q1] input[value=A]').setValue(true)
    await wrapper.get('[data-testid=guided-question-q2] input[value=A]').setValue(true)
    await wrapper.get('[data-testid=guided-submit]').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[data-testid=guided-lesson]').text()).toContain('IA fora do ar.')
    await wrapper.get('[data-testid=guided-lesson] button').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid=guided-lesson]').text()).toContain('RBAC controla acesso.')
  })

  it('chamada de IA anterior ainda rodando (429): espera e tenta de novo sem mostrar erro', async () => {
    vi.useFakeTimers()
    try {
      mocks.getStudyLesson
        .mockRejectedValueOnce(
          new ApiError(429, 'AI_CALL_IN_PROGRESS', 'Aguarde a resposta anterior terminar.'),
        )
        .mockResolvedValue({ content: '## Aula pronta\nRBAC controla acesso.' })
      const { wrapper } = mountStep()
      await wrapper.get('[data-testid=guided-start]').trigger('click')
      await vi.advanceTimersByTimeAsync(0)
      await wrapper.get('[data-testid=guided-question-q1] input[value=A]').setValue(true)
      await wrapper.get('[data-testid=guided-question-q2] input[value=A]').setValue(true)
      await wrapper.get('[data-testid=guided-submit]').trigger('submit')
      await vi.advanceTimersByTimeAsync(0)
      expect(wrapper.get('[data-testid=guided-lesson]').text()).not.toContain('Aguarde')
      await vi.advanceTimersByTimeAsync(3_000)
      expect(mocks.getStudyLesson).toHaveBeenCalledTimes(2)
      expect(wrapper.get('[data-testid=guided-lesson]').text()).toContain('RBAC controla acesso.')
    } finally {
      vi.useRealTimers()
    }
  })

  it('falha ao gerar mostra a mensagem do servidor e deixa tentar de novo', async () => {
    mocks.createStudyQuiz.mockRejectedValueOnce(
      new ApiError(
        429,
        'STUDY_TIME_LIMIT',
        'Você usou todo o tempo de estudo seguido do seu plano.',
      ),
    )
    const { wrapper } = mountStep()
    await wrapper.get('[data-testid=guided-start]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toContain('tempo de estudo seguido')
    await wrapper.get('[data-testid=guided-start]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Pergunta 1 do Rancher?')
  })

  it('recarregar a página retoma o questionário e as respostas', async () => {
    mocks.getStudyQuiz.mockResolvedValue({
      id: 'quiz-1',
      topic: 'Rancher',
      questions,
      result: null,
      lesson: null,
    })
    const learning = useLearningStore()
    learning.sessions[TOPIC] = {
      notes: { 's1:quiz': 'quiz-1', 's1:answers': JSON.stringify({ q1: 'B' }) },
    } as unknown as ActiveSession
    const wrapper = mount(GuidedStudy, { props })
    await flushPromises()
    expect(mocks.createStudyQuiz).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('1 de 2 respondidas')
    expect(
      (wrapper.get('[data-testid=guided-question-q1] input[value=B]').element as HTMLInputElement)
        .checked,
    ).toBe(true)
  })

  it('questionário já corrigido volta com resultado e aula guardada, sem gastar IA', async () => {
    mocks.getStudyQuiz.mockResolvedValue({
      id: 'quiz-1',
      topic: 'Rancher',
      questions,
      result,
      lesson: 'Aula guardada',
    })
    const learning = useLearningStore()
    learning.sessions[TOPIC] = {
      notes: { 's1:quiz': 'quiz-1' },
      total: 0,
      correct: 0,
      guessed: 0,
      errors: [],
    } as unknown as ActiveSession
    const wrapper = mount(GuidedStudy, { props })
    await flushPromises()
    expect(wrapper.get('[data-testid=guided-result]').text()).toContain('Você acertou 1 de 2')
    expect(wrapper.get('[data-testid=guided-lesson]').text()).toContain('Aula guardada')
    expect(mocks.getStudyLesson).not.toHaveBeenCalled()
  })

  it('questionário que não existe mais recomeça da introdução', async () => {
    mocks.getStudyQuiz.mockRejectedValue(
      new ApiError(404, undefined, 'Questionário não encontrado.'),
    )
    const learning = useLearningStore()
    learning.sessions[TOPIC] = {
      notes: { 's1:quiz': 'velho' },
      total: 0,
      correct: 0,
      guessed: 0,
      errors: [],
    } as unknown as ActiveSession
    const wrapper = mount(GuidedStudy, { props })
    await flushPromises()
    expect(wrapper.find('[data-testid=guided-start]').exists()).toBe(true)
    expect(learning.sessions[TOPIC]!.notes['s1:quiz']).toBe('')
  })

  it('o aluno reporta uma questão com motivo e comentário', async () => {
    const { wrapper } = mountStep()
    await wrapper.get('[data-testid=guided-start]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid=guided-report-q2]').trigger('click')
    const dialog = wrapper.get('[data-testid=guided-report-dialog]')
    await dialog.get('input[value=UNCLEAR]').setValue(true)
    await dialog.get('textarea').setValue('Duas alternativas servem.')
    await dialog.trigger('submit')
    await flushPromises()
    expect(mocks.reportStudyQuestion).toHaveBeenCalledWith('quiz-1', 'q2', {
      reason: 'UNCLEAR',
      comment: 'Duas alternativas servem.',
    })
    expect(wrapper.find('[data-testid=guided-report-dialog]').exists()).toBe(false)
  })

  describe('aula em páginas (5 a 8) e conclusão da etapa', () => {
    const lessonPages = [1, 2, 3, 4, 5].map((n) => ({
      concept: `Ponto ${n}`,
      title: `Página ${n}`,
      content: `Conteúdo ${n}`,
      answer: `Resposta ${n}`,
    }))
    const finalChecks = [1, 2, 3].map((n) => ({
      id: `c${n}`,
      prompt: `Verificação ${n}?`,
      options: ['A', 'B', 'C', 'D'].map((key) => ({ key, text: `Alt ${key}` })),
    }))

    it('a aula nova vem em páginas e a etapa não é liberada só por ter lido a primeira', async () => {
      mocks.getStudyLesson.mockResolvedValue({
        pages: lessonPages,
        checks: finalChecks,
        checksResult: null,
      })
      const { wrapper, learning } = mountStep()
      await wrapper.get('[data-testid=guided-start]').trigger('click')
      await flushPromises()
      await wrapper.get('[data-testid=guided-question-q1] input[value=A]').setValue(true)
      await wrapper.get('[data-testid=guided-question-q2] input[value=A]').setValue(true)
      await wrapper.get('[data-testid=guided-submit]').trigger('submit')
      await flushPromises()
      expect(wrapper.get('[data-testid=guided-lesson]').text()).toContain('Página 1 de 5')
      expect(wrapper.get('[data-testid=guided-lesson]').text()).toContain('Conteúdo 1')
      expect(learning.sessions[TOPIC]!.notes['s1:done']).toBeUndefined()
    })

    it('recarregar com a aula já gravada mostra as páginas sem pedir a IA de novo', async () => {
      mocks.getStudyQuiz.mockResolvedValue({
        id: 'quiz-1',
        topic: 'Rancher',
        questions,
        result,
        lesson: null,
        pages: lessonPages,
        checks: finalChecks,
        checksResult: null,
      })
      const learning = useLearningStore()
      learning.sessions[TOPIC] = {
        notes: { 's1:quiz': 'quiz-1' },
        total: 0,
        correct: 0,
        guessed: 0,
        errors: [],
      } as unknown as ActiveSession
      const wrapper = mount(GuidedStudy, { props })
      await flushPromises()
      expect(wrapper.get('[data-testid=guided-lesson]').text()).toContain('Página 1 de 5')
      expect(mocks.getStudyLesson).not.toHaveBeenCalled()
    })

    it('aula antiga (texto único) não trava a conclusão: marca a etapa como estudada', async () => {
      mocks.getStudyQuiz.mockResolvedValue({
        id: 'quiz-1',
        topic: 'Rancher',
        questions,
        result,
        lesson: 'Aula guardada',
        pages: null,
        checks: null,
        checksResult: null,
      })
      const learning = useLearningStore()
      learning.sessions[TOPIC] = {
        notes: { 's1:quiz': 'quiz-1' },
        total: 0,
        correct: 0,
        guessed: 0,
        errors: [],
      } as unknown as ActiveSession
      const wrapper = mount(GuidedStudy, { props })
      await flushPromises()
      expect(wrapper.get('[data-testid=guided-lesson]').text()).toContain('Aula guardada')
      expect(learning.sessions[TOPIC]!.notes['s1:done']).toBe('1')
    })

    it('perguntas copiadas de um estudo anterior seguem o mesmo caminho do questionário novo', async () => {
      mocks.createStudyQuiz.mockResolvedValue({
        id: 'quiz-2',
        topic: 'Rancher',
        questions,
        reused: true,
      })
      const { wrapper } = mountStep()
      await wrapper.get('[data-testid=guided-start]').trigger('click')
      await flushPromises()
      expect(wrapper.text()).toContain('Pergunta 1 do Rancher?')
    })
  })

  describe('captura de tela no reporte', () => {
    const image = (type = 'image/png', size = 100) =>
      new File([new Uint8Array(size)], 'print.png', { type })
    const pasteEvent = (items: unknown[]) => {
      const event = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'clipboardData', { value: { items } })
      return event
    }
    const imageItem = (file: File) => ({
      kind: 'file',
      type: file.type,
      getAsFile: () => file,
    })
    async function openDialog() {
      const { wrapper } = mountStep()
      await wrapper.get('[data-testid=guided-start]').trigger('click')
      await flushPromises()
      await wrapper.get('[data-testid=guided-report-q2]').trigger('click')
      return { wrapper, dialog: wrapper.get('[data-testid=guided-report-dialog]') }
    }

    it('colar uma imagem (Ctrl+V) anexa a captura e ela vai no envio', async () => {
      const { wrapper, dialog } = await openDialog()
      expect(dialog.get('[data-testid=guided-report-screenshot]').text()).toContain('Ctrl')
      const file = image()
      const event = pasteEvent([imageItem(file)])
      dialog.element.dispatchEvent(event)
      await flushPromises()
      expect(event.defaultPrevented).toBe(true)
      expect(wrapper.find('[data-testid=guided-report-remove-screenshot]').exists()).toBe(true)
      await dialog.trigger('submit')
      await flushPromises()
      expect(mocks.reportStudyQuestion).toHaveBeenCalledWith(
        'quiz-1',
        'q2',
        expect.objectContaining({ reason: 'WRONG_ANSWER', screenshot: file }),
      )
      expect(wrapper.find('[data-testid=guided-report-dialog]').exists()).toBe(false)
    })

    it('texto colado segue normal e não anexa nada', async () => {
      const { wrapper, dialog } = await openDialog()
      const event = pasteEvent([{ kind: 'string', type: 'text/plain', getAsFile: () => null }])
      dialog.element.dispatchEvent(event)
      await flushPromises()
      expect(event.defaultPrevented).toBe(false)
      expect(wrapper.find('[data-testid=guided-report-remove-screenshot]').exists()).toBe(false)
      await dialog.trigger('submit')
      await flushPromises()
      expect(mocks.reportStudyQuestion.mock.calls[0]![2]).not.toHaveProperty(
        'screenshot',
        expect.anything(),
      )
    })

    it('tipo diferente ou mais de 2 MB é barrado com aviso e não é anexado', async () => {
      const { wrapper, dialog } = await openDialog()
      dialog.element.dispatchEvent(pasteEvent([imageItem(image('image/gif'))]))
      await flushPromises()
      expect(wrapper.get('[data-testid=guided-report-screenshot] [role=alert]').text()).toContain(
        'PNG, JPEG ou WEBP de até 2 MB',
      )
      dialog.element.dispatchEvent(pasteEvent([imageItem(image('image/png', 2 * 1024 * 1024 + 1))]))
      await flushPromises()
      expect(wrapper.find('[data-testid=guided-report-remove-screenshot]').exists()).toBe(false)
    })

    it('escolher arquivo funciona como alternativa e dá para remover antes de enviar', async () => {
      const { wrapper, dialog } = await openDialog()
      const input = dialog.get('[data-testid=guided-report-file]')
      Object.defineProperty(input.element, 'files', { value: [image('image/webp')] })
      await input.trigger('change')
      expect(wrapper.find('[data-testid=guided-report-remove-screenshot]').exists()).toBe(true)
      await wrapper.get('[data-testid=guided-report-remove-screenshot]').trigger('click')
      expect(wrapper.find('[data-testid=guided-report-remove-screenshot]').exists()).toBe(false)
      expect(wrapper.find('[data-testid=guided-report-file]').exists()).toBe(true)
    })

    it('arrastar e soltar a imagem na área também anexa; tipo errado é barrado', async () => {
      const { wrapper, dialog } = await openDialog()
      const drop = (file: File) => {
        const event = new Event('drop', { bubbles: true, cancelable: true })
        Object.defineProperty(event, 'dataTransfer', { value: { files: [file] } })
        dialog.get('[data-testid=guided-report-drop]').element.dispatchEvent(event)
      }
      drop(image('image/gif'))
      await flushPromises()
      expect(wrapper.find('[data-testid=guided-report-remove-screenshot]').exists()).toBe(false)
      expect(wrapper.find('[data-testid=guided-report-screenshot] [role=alert]').exists()).toBe(
        true,
      )
      const file = image()
      drop(file)
      await flushPromises()
      expect(wrapper.find('[data-testid=guided-report-remove-screenshot]').exists()).toBe(true)
      await dialog.trigger('submit')
      await flushPromises()
      expect(mocks.reportStudyQuestion).toHaveBeenCalledWith(
        'quiz-1',
        'q2',
        expect.objectContaining({ screenshot: file }),
      )
    })

    it('reabrir o diálogo começa sem a captura da vez anterior', async () => {
      const { wrapper, dialog } = await openDialog()
      dialog.element.dispatchEvent(pasteEvent([imageItem(image())]))
      await flushPromises()
      await wrapper.get('button.cursor-pointer.rounded-xl').trigger('click') // Cancelar
      await wrapper.get('[data-testid=guided-report-q1]').trigger('click')
      expect(wrapper.find('[data-testid=guided-report-remove-screenshot]').exists()).toBe(false)
    })
  })
})
