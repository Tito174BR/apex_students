import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: {
    getLearningAssist: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
    getStudyQuiz: vi.fn<() => Promise<unknown>>(async () => ({
      id: 'w1',
      questions: [],
      result: null,
    })),
  },
}))

import StepContent from '../StepContent.vue'
import { useLearningStore } from '@/stores/learning'
import { useTutorStore } from '@/stores/tutor'
import type { SessionStep } from '@/types/api'

const TOPIC = 'tecnico:docker'
const step: SessionStep = {
  id: '3-questions',
  kind: 'QUESTIONS',
  title: 'Questões · bloco 1',
  description: '',
  minMinutes: 25,
  maxMinutes: 25,
  topic: { id: TOPIC, topic: 'Docker', discipline: 'Técnico' },
}

function mountStep(
  stepOverride: Partial<SessionStep> = {},
  errors: unknown[] = [],
  sessionExtra: Record<string, unknown> = {},
) {
  setActivePinia(createPinia())
  const learning = useLearningStore()
  learning.sessions[TOPIC] = {
    notes: {},
    assists: {},
    skeleton: { concept: '', example: '', pitfall: '' },
    errors,
    total: 0,
    correct: 0,
    guessed: 0,
    ...sessionExtra,
  } as never
  const router = createRouter({ history: createMemoryHistory(), routes: [] })
  return {
    wrapper: mount(StepContent, {
      props: { topicId: TOPIC, step: { ...step, ...stepOverride } },
      global: { plugins: [router] },
    }),
    learning,
  }
}

const entry = (over: object) => ({
  id: 'e1',
  topicId: TOPIC,
  question: 'Qual comando lista os pods?',
  why: '',
  rule: 'B) kubectl get pods — lista os pods',
  type: null,
  createdAt: '2026-11-15T00:00:00Z',
  ...over,
})

describe('StepContent — etapa de questões', () => {
  beforeEach(() => vi.clearAllMocks())

  it('não tem mais placar manual: o bloco corrigido pelo servidor é a fonte', () => {
    const { wrapper } = mountStep()
    expect(wrapper.find('[data-testid=scoreboard]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Placar da sessão')
    expect(wrapper.find('[data-testid=guided-study]').exists()).toBe(true)
  })

  it('"Explique seu raciocínio" fica sempre à vista, sem precisar abrir nada', () => {
    const { wrapper } = mountStep()
    const section = wrapper.get('[data-testid=self-explanation]')
    expect(section.text()).toContain('Explique seu raciocínio')
    expect(wrapper.find('details').exists()).toBe(false)
    expect(section.get('textarea').isVisible()).toBe(true)
  })
})

describe('StepContent — estudo guiado na 2ª sessão', () => {
  it('parte do questionário do aquecimento quando o plano tem aquecimento', async () => {
    const { api } = await import('@/lib/api')
    const guided = { id: '2-guided_study', kind: 'GUIDED_STUDY' as const, title: 'Estudo guiado' }
    mountStep(guided, [], {
      plan: {
        steps: [
          { ...step, id: '1-recall', kind: 'RECALL' },
          { ...step, ...guided },
        ],
      },
      notes: { '1-recall:quiz': 'w1' },
    })
    await Promise.resolve()
    expect(api.getStudyQuiz).toHaveBeenCalledWith('w1')
  })

  it('na 1ª sessão (sem aquecimento no plano) não segue nenhum questionário', async () => {
    const { api } = await import('@/lib/api')
    vi.mocked(api.getStudyQuiz).mockClear()
    const guided = { id: '1-guided_study', kind: 'GUIDED_STUDY' as const, title: 'Estudo guiado' }
    mountStep(guided, [], { plan: { steps: [{ ...step, ...guided }] } })
    await Promise.resolve()
    expect(api.getStudyQuiz).not.toHaveBeenCalled()
  })
})

describe('StepContent — aquecimento (recuperação ativa)', () => {
  const recall = { id: '1-recall', kind: 'RECALL' as const, title: 'Aquecimento' }

  it('tem o questionário e os dois campos: o que mais lembra e o que ainda tem dúvida', () => {
    const { wrapper } = mountStep(recall)
    expect(wrapper.find('[data-testid=guided-study]').exists()).toBe(true)
    expect(wrapper.text()).toContain('O que ficou da última vez?')
    expect(wrapper.get('[data-testid=recall-remember]').text()).toContain('O que mais você lembra?')
    expect(wrapper.get('[data-testid=recall-doubt]').text()).toContain(
      'O que ainda tem dúvida ou não entendeu?',
    )
  })

  it('os textos ficam nas anotações da sessão e a dúvida vai para o tutor', async () => {
    const { wrapper, learning } = mountStep(recall)
    await wrapper.get('#remember-1-recall').setValue('Lembro de pods e services')
    await wrapper.get('#doubt-1-recall').setValue('RBAC')
    const notes = learning.sessions[TOPIC]!.notes
    expect(notes['1-recall:lembra']).toBe('Lembro de pods e services')
    expect(notes['1-recall:duvida']).toBe('RBAC')
    await wrapper.get('[data-testid=recall-ask-tutor]').trigger('click')
    const tutor = useTutorStore()
    expect(tutor.open).toBe(true)
  })
})

describe('StepContent — correção ativa e caderno de erros', () => {
  const correction = { id: '5-correction', kind: 'CORRECTION' as const, title: 'Correção ativa' }
  const log = { id: '6-error_log', kind: 'ERROR_LOG' as const, title: 'Caderno de erros' }

  it('sem erros, explica que nada há para corrigir', () => {
    const { wrapper } = mountStep(correction)
    expect(wrapper.text()).toContain('Nada para corrigir por enquanto')
    expect(wrapper.text()).not.toContain('placar')
  })

  it('mostra cada erro vindo do bloco, já com a questão, e o "por que errei" é salvo na sessão', async () => {
    const { wrapper, learning } = mountStep(correction, [
      entry({}),
      entry({ id: 'e2', question: 'Qual a imagem?', answeredCorrectly: true, type: 'chute' }),
    ])
    const articles = wrapper.findAll('article')
    expect(articles).toHaveLength(2)
    expect((wrapper.get('#q-e1').element as HTMLInputElement).value).toBe(
      'Qual comando lista os pods?',
    )
    expect(articles[1]!.text()).toContain('Acerto no chute')
    await wrapper.get('#why-e1').setValue('Confundi get com list')
    expect(learning.sessions[TOPIC]!.errors[0]!.why).toBe('Confundi get com list')
  })

  it('a correção ativa mostra a resposta dada e a correta; no chute, só o que acertou', () => {
    const { wrapper } = mountStep(correction, [
      entry({ given: 'B) kubectl list', correctAnswer: 'A) kubectl get pods' }),
      entry({
        id: 'e2',
        answeredCorrectly: true,
        type: 'chute',
        given: 'A) kubectl get pods',
        correctAnswer: 'A) kubectl get pods',
      }),
    ])
    const [miss, guess] = wrapper.findAll('[data-testid=error-answers]')
    expect(miss!.text()).toContain('Sua resposta')
    expect(miss!.text()).toContain('B) kubectl list')
    expect(miss!.text()).toContain('Resposta correta')
    expect(miss!.text()).toContain('A) kubectl get pods')
    expect(guess!.text()).not.toContain('Sua resposta')
    expect(guess!.text()).toContain('Você acertou (no chute)')
  })

  it('o caderno de erros é uma grade de cards, um por erro, com a certa e a dada', () => {
    const { wrapper } = mountStep(log, [
      entry({ given: 'B) kubectl list', correctAnswer: 'A) kubectl get pods' }),
      entry({ id: 'e2', question: 'Outra questão?' }),
    ])
    expect(wrapper.find('.grid.md\\:grid-cols-2').exists()).toBe(true)
    const cards = wrapper.findAll('[data-testid=error-card]')
    expect(cards).toHaveLength(2)
    expect(cards[0]!.classes()).toContain('rounded-2xl')
    expect(cards[0]!.text()).toContain('Certa: A) kubectl get pods')
    expect(cards[0]!.text()).toContain('Você: B) kubectl list')
    expect(cards[1]!.text()).not.toContain('Certa:')
  })

  it('o caderno mostra a regra já preenchida e deixa escolher o tipo do erro', async () => {
    const { wrapper, learning } = mountStep(log, [entry({})])
    expect(wrapper.text()).toContain('Qual comando lista os pods?')
    expect((wrapper.get('#rule-e1').element as HTMLInputElement).value).toContain(
      'kubectl get pods',
    )
    await wrapper
      .findAll('[role=radio]')
      .find((b) => b.text() === 'Interpretei errado')!
      .trigger('click')
    expect(learning.sessions[TOPIC]!.errors[0]!.type).toBe('interpretei')
  })
})
