import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { useAuthStore } from '../auth'
import { progressScore, useLearningStore } from '../learning'
import type { Placement, SessionPlan, TopicProgress } from '@/types/api'

const {
  getSessionPlan,
  completeMyLearningSession,
  getPlacement,
  getDiagnosticQuestions,
  studyPersonalTopic,
} = vi.hoisted(() => ({
  getSessionPlan: vi.fn<(input: unknown) => Promise<SessionPlan>>(),
  completeMyLearningSession: vi.fn<(outcome: unknown) => Promise<TopicProgress>>(),
  getPlacement: vi.fn<(input: unknown) => Promise<Placement>>(),
  getDiagnosticQuestions: vi.fn<(topic: unknown) => Promise<{ questions: unknown[] }>>(),
  studyPersonalTopic: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
}))
vi.mock('@/lib/api', () => ({
  api: {
    getSessionPlan,
    completeMyLearningSession,
    getPlacement,
    getDiagnosticQuestions,
    studyPersonalTopic,
  },
}))

const placement: Placement = {
  entry: 'PARTIAL',
  priorKnowledge: 0.5,
  evidence: 'DEMONSTRATED',
  reliability: 'LOW',
  gaps: [{ concept: { name: 'Grandezas inversas' }, reason: 'GUESSED' }],
  known: [{ name: 'Proporção direta' }],
  reason: 'Você acertou parte das questões.',
}
const progressAfterOneSession: TopicProgress = {
  topicId: 'matematica:regra-de-tres',
  status: 'LEARNING',
  mastery: 0.5,
  sessions: 1,
  reviewStage: 1,
  lastStudiedAt: '2026-10-09T12:00:00.000Z',
  nextReviewAt: '2026-10-10T12:00:00.000Z',
}

const topic = {
  id: 'matematica:regra-de-tres',
  topic: 'Regra de três',
  discipline: 'Matemática',
  disciplineId: 'matematica',
}
const plan: SessionPlan = {
  minMinutes: 50,
  maxMinutes: 70,
  steps: [
    {
      id: '1-theory',
      kind: 'THEORY',
      title: 'Teoria',
      description: '',
      minMinutes: 40,
      maxMinutes: 60,
      topic,
    },
    {
      id: '2-questions',
      kind: 'QUESTIONS',
      title: 'Questões',
      description: '',
      minMinutes: 10,
      maxMinutes: 10,
      topic,
    },
  ],
}

// Mesmo stub de auth.spec.ts: o localStorage global do Node conflita com o jsdom.
function createMemoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    clear: () => data.clear(),
    key: (index) => Array.from(data.keys())[index] ?? null,
    get length() {
      return data.size
    },
  }
}

/** Um bloco de prática corrigido (conta para a nota do assunto); `errors` fica sem texto, como no placar. */
function practiced(
  learning: ReturnType<typeof useLearningStore>,
  topicId: string,
  total: number,
  correct: number,
  guessed = 0,
): void {
  learning.recordPracticeBlock(topicId, `bloco-${total}-${correct}-${guessed}`, {
    total,
    correct,
    guessed,
    countsForProgress: true,
    entries: [],
  })
}

describe('useLearningStore', () => {
  beforeEach(async () => {
    vi.stubGlobal('localStorage', createMemoryStorage())
    setActivePinia(createPinia())
    getSessionPlan.mockReset().mockResolvedValue(plan)
    completeMyLearningSession.mockReset()
    getPlacement.mockReset().mockResolvedValue(placement)
    getDiagnosticQuestions.mockReset()
    useAuthStore().user = { id: 'user-a' } as never
    // Rascunho da conta já carregado (conta nova, sem estudos).
    await useLearningStore().load()
  })

  it('pede o roteiro ao backend com o histórico do assunto e retoma sem pedir de novo', async () => {
    const learning = useLearningStore()
    learning.rememberTopics([topic])
    await learning.start(topic.id)
    expect(getSessionPlan).toHaveBeenCalledWith(
      expect.objectContaining({ completedSessions: 0, dueReviews: 0 }),
    )

    learning.setPaused(topic.id, true)
    const resumed = await learning.start(topic.id)
    expect(resumed.status).toBe('ACTIVE')
    expect(getSessionPlan).toHaveBeenCalledTimes(1)
  })

  it('assunto pessoal conclui no endpoint próprio, com placar e chave, e guarda o progresso (BR-PERSONAL-006)', async () => {
    const learning = useLearningStore()
    learning.rememberPersonalTopics([{ id: 'p1', title: 'Genética', sessions: 0 } as never])
    const id = 'personal:p1'
    expect(learning.topics[id]).toMatchObject({ topic: 'Genética', disciplineId: 'personal' })
    await learning.start(id)
    practiced(learning, id, 5, 4)
    studyPersonalTopic.mockResolvedValue({
      id: 'p1',
      title: 'Genética',
      status: 'LEARNING',
      mastery: 0.6,
      sessions: 1,
      reviewStage: 1,
      lastStudiedAt: '2026-11-12T12:00:00Z',
      nextReviewAt: '2026-11-13T12:00:00Z',
    })
    const progress = await learning.finish(id, 3)
    expect(completeMyLearningSession).not.toHaveBeenCalled()
    expect(studyPersonalTopic).toHaveBeenCalledWith('p1', {
      confidence: 3,
      correct: 4,
      total: 5,
      guessed: 0,
      idempotencyKey: expect.any(String),
    })
    expect(progress).toMatchObject({ topicId: id, mastery: 0.6, sessions: 1 })
    expect(learning.progress[id]).toEqual(progress)
  })

  it('placar cria um rascunho de erro por questão errada', async () => {
    const learning = useLearningStore()
    learning.rememberTopics([topic])
    await learning.start(topic.id)
    learning.setScore(topic.id, 5, 2)
    expect(learning.sessions[topic.id]!.errors).toHaveLength(3)
    learning.setScore(topic.id, 5, 9)
    expect(learning.sessions[topic.id]!.correct).toBe(5)
    expect(learning.sessions[topic.id]!.errors).toHaveLength(0)
  })

  it('bloco de prática entra no placar uma vez só e já preenche o caderno de erros', async () => {
    const learning = useLearningStore()
    learning.rememberTopics([topic])
    await learning.start(topic.id)
    const block = {
      total: 8,
      correct: 6,
      guessed: 1,
      entries: [
        { question: 'Q3?', rule: 'B) regra — porque sim', answeredCorrectly: false },
        { question: 'Q5?', rule: 'A) outra — explicação', answeredCorrectly: false },
        { question: 'Q7?', rule: 'C) chute — explicação', answeredCorrectly: true },
      ],
    }
    learning.recordPracticeBlock(topic.id, '3-questions', block)
    learning.recordPracticeBlock(topic.id, '3-questions', block) // recarregar não soma de novo
    const session = learning.sessions[topic.id]!
    expect(session).toMatchObject({ total: 8, correct: 6, guessed: 1 })
    expect(session.errors.map((e) => [e.question, e.answeredCorrectly ?? false])).toEqual([
      ['Q3?', false],
      ['Q5?', false],
      ['Q7?', true],
    ])
    expect(session.errors[0]!.rule).toContain('porque sim')
    // Um segundo bloco soma ao placar e não apaga o que já foi preenchido.
    learning.recordPracticeBlock(topic.id, '5-questions', {
      total: 8,
      correct: 8,
      guessed: 0,
      entries: [],
    })
    expect(session).toMatchObject({ total: 16, correct: 14, guessed: 1 })
    expect(session.errors).toHaveLength(3)
    expect(session.errors[0]!.question).toBe('Q3?')
  })

  it('assunto pessoal apagado no servidor sai da lista; "esquecer" tira dos recentes sem apagar o catálogo', async () => {
    const learning = useLearningStore()
    learning.rememberTopics([topic])
    learning.topics[topic.id]!.lastOpenedAt = '2026-11-01T00:00:00Z'
    const keep = { id: 'k1', title: 'Fica', sessions: 0 } as never
    const gone = { id: 'g1', title: 'Some', sessions: 0 } as never
    learning.rememberPersonalTopics([keep, gone])
    expect(Object.keys(learning.topics).filter((id) => id.startsWith('personal:'))).toHaveLength(2)
    learning.rememberPersonalTopics([keep]) // a lista do servidor não tem mais o "gone"
    expect(Object.keys(learning.topics).filter((id) => id.startsWith('personal:'))).toEqual([
      'personal:k1',
    ])
    learning.forgetTopic(topic.id)
    expect(learning.topics[topic.id]).toBeDefined() // continua no plano
    expect(learning.topics[topic.id]!.lastOpenedAt).toBeUndefined() // mas sai dos recentes
    learning.forgetTopic('personal:k1')
    expect(learning.topics['personal:k1']).toBeUndefined()
  })

  it('avança até o encerramento sem passar do fim', async () => {
    const learning = useLearningStore()
    learning.rememberTopics([topic])
    await learning.start(topic.id)
    learning.completeStep(topic.id)
    learning.completeStep(topic.id)
    learning.completeStep(topic.id)
    const session = learning.sessions[topic.id]!
    expect(session.stepIndex).toBe(2)
    expect(session.completedSteps).toEqual(['1-theory', '2-questions'])
  })

  it('pré-teste e aquecimento não entram na nota enviada ao servidor; só os blocos de prática', async () => {
    completeMyLearningSession.mockResolvedValue(progressAfterOneSession)
    const learning = useLearningStore()
    learning.rememberTopics([topic])
    await learning.start(topic.id)
    const block = (stepId: string, total: number, correct: number, countsForProgress?: boolean) =>
      learning.recordPracticeBlock(topic.id, stepId, {
        total,
        correct,
        guessed: 0,
        countsForProgress,
        entries: [],
      })
    block('1-guided_study', 8, 2) // pré-teste: ainda não sabia
    block('1-recall', 8, 3) // aquecimento
    block('3-questions', 8, 7, true)
    block('5-questions', 8, 7, true)
    const session = learning.sessions[topic.id]!
    // O placar e o caderno veem tudo (24 respondidas, 12 erradas)...
    expect(session).toMatchObject({ total: 32, correct: 19 })
    expect(session.errors.filter((e) => !e.answeredCorrectly)).toHaveLength(13)
    // ...mas a nota do assunto vem só da prática: 14 de 16, não 19 de 32.
    expect(progressScore(session)).toEqual({ total: 16, correct: 14, guessed: 0 })
    await learning.finish(topic.id, 3)
    expect(completeMyLearningSession).toHaveBeenCalledWith(
      expect.objectContaining({ correct: 14, total: 16 }),
    )
    expect(learning.history[0]).toMatchObject({ correct: 14, total: 16 })
  })

  it('sessão antiga (sem o campo de prática) continua usando o placar inteiro', async () => {
    completeMyLearningSession.mockResolvedValue(progressAfterOneSession)
    const learning = useLearningStore()
    learning.rememberTopics([topic])
    await learning.start(topic.id)
    delete learning.sessions[topic.id]!.practice
    learning.setScore(topic.id, 5, 4)
    await learning.finish(topic.id, 3)
    expect(completeMyLearningSession).toHaveBeenCalledWith(
      expect.objectContaining({ correct: 4, total: 5 }),
    )
  })

  it('o encerramento só abre com todas as etapas concluídas', async () => {
    const learning = useLearningStore()
    learning.rememberTopics([topic])
    await learning.start(topic.id)
    const session = learning.sessions[topic.id]!
    // Pula direto para a última etapa e tenta concluí-la: a primeira continua pendente.
    learning.goToStep(topic.id, 1)
    learning.completeStep(topic.id)
    expect(session.stepIndex).toBe(1) // não foi ao encerramento
    expect(session.completedSteps).toEqual(['2-questions'])
    expect(learning.pendingSteps(topic.id).map((s) => s.id)).toEqual(['1-theory'])
    // O item "Encerramento" da rotina também não abre.
    learning.goToStep(topic.id, 2)
    expect(session.stepIndex).toBe(1)
    // Concluída a que faltava, o encerramento abre e concluir a última leva até ele.
    learning.goToStep(topic.id, 0)
    learning.completeStep(topic.id)
    expect(session.stepIndex).toBe(1)
    learning.completeStep(topic.id)
    expect(session.stepIndex).toBe(2)
    learning.goToStep(topic.id, 2)
    expect(session.stepIndex).toBe(2)
  })

  it('concluir guarda o progresso do backend, move erros preenchidos pro caderno e persiste', async () => {
    const progress: TopicProgress = {
      topicId: topic.id,
      status: 'LEARNING',
      mastery: 0.5,
      sessions: 1,
      reviewStage: 1,
      lastStudiedAt: '2026-10-09T12:00:00.000Z',
      nextReviewAt: '2026-10-10T12:00:00.000Z',
    }
    completeMyLearningSession.mockResolvedValue(progress)
    const learning = useLearningStore()
    learning.rememberTopics([topic])
    await learning.start(topic.id)
    practiced(learning, topic.id, 4, 2)
    learning.sessions[topic.id]!.errors[0]!.why = 'confundi direta com inversa'

    await learning.finish(topic.id, 3)

    expect(completeMyLearningSession).toHaveBeenCalledWith(
      expect.objectContaining({ correct: 2, total: 4, confidence: 3 }),
    )
    expect(learning.sessions[topic.id]).toBeUndefined()
    expect(learning.errorLog).toHaveLength(1)
    expect(learning.history).toEqual([
      expect.objectContaining({
        topicId: topic.id,
        disciplineId: 'matematica',
        correct: 2,
        total: 4,
      }),
    ])

    // O rascunho local da conta volta ao recarregar.
    const reloaded = useLearningStore()
    reloaded.$reset()
    await reloaded.hydrate()
    expect(await reloaded.saveNow()).toBe(true)
    expect(reloaded.status).toBe('ready')
    expect(reloaded.progress[topic.id]?.status).toBe('LEARNING')
    expect(reloaded.dueReviewIds(new Date('2026-10-11T00:00:00.000Z'))).toEqual([topic.id])
  })

  it('marca o objetivo do assunto, conta acessos e só intercala dentro do mesmo objetivo', async () => {
    const learning = useLearningStore()
    const other = {
      ...topic,
      id: 'direito:constitucional',
      topic: 'Constituição',
      disciplineId: 'direito',
    }
    learning.rememberTopics([topic], 'enem')
    learning.rememberTopics([other], 'concurso')

    await learning.start(topic.id)
    expect(learning.topics[topic.id]).toMatchObject({ goal: 'enem', opens: 1 })
    expect(getSessionPlan).toHaveBeenCalledWith(expect.objectContaining({ interleaveWith: [] }))

    // Reaprender a lista do plano não zera o histórico de acessos.
    learning.rememberTopics([topic], 'enem')
    expect(learning.topics[topic.id]?.opens).toBe(1)
  })

  it('o mesmo assunto registrado por dois objetivos fica nos dois', () => {
    const learning = useLearningStore()
    learning.rememberTopics([topic], 'obj-if')
    learning.rememberTopics([topic], 'obj-trt')
    expect(learning.topics[topic.id]?.objectives).toEqual(['obj-if', 'obj-trt'])
    expect(learning.topics[topic.id]?.goal).toBe('obj-if')
  })

  // --- F5: diagnóstico inicial ----------------------------------------------

  describe('diagnóstico inicial', () => {
    it('needsDiagnostic só pra assunto novo (sem progresso, sessão ou diagnóstico)', async () => {
      const learning = useLearningStore()
      learning.rememberTopics([topic])
      expect(learning.needsDiagnostic(topic.id)).toBe(true)

      learning.skipDiagnostic(topic.id)
      expect(learning.needsDiagnostic(topic.id)).toBe(false)

      const other = { ...topic, id: 'matematica:porcentagem' }
      learning.rememberTopics([other])
      await learning.start(other.id)
      expect(learning.needsDiagnostic(other.id)).toBe(false)

      learning.progress['x:y'] = { ...progressAfterOneSession, topicId: 'x:y' }
      expect(learning.needsDiagnostic('x:y')).toBe(false)
    })

    it('submitDiagnostic guarda o placement do backend; skipDiagnostic não chama a API', async () => {
      const learning = useLearningStore()
      learning.rememberTopics([topic])
      learning.skipDiagnostic('outro:assunto')
      expect(getPlacement).not.toHaveBeenCalled()

      await learning.submitDiagnostic(topic.id, { kind: 'ANSWERED', answers: [] })
      expect(learning.diagnosticFor(topic.id)).toMatchObject({ status: 'DONE', placement })

      await learning.declareNeverSeen('a:b')
      expect(getPlacement).toHaveBeenLastCalledWith({ kind: 'NEVER_SEEN' })
    })

    it('start() manda entry e focusConcepts na primeira sessão; a entrada escolhida vence', async () => {
      const learning = useLearningStore()
      learning.rememberTopics([topic])
      await learning.submitDiagnostic(topic.id, { kind: 'ANSWERED', answers: [] })
      learning.chooseEntry(topic.id, 'FOUNDATIONS')
      await learning.start(topic.id)
      expect(getSessionPlan).toHaveBeenLastCalledWith(
        expect.objectContaining({ entry: 'FOUNDATIONS', focusConcepts: ['Grandezas inversas'] }),
      )
    })

    it('start() sem entry quando o diagnóstico foi pulado ou já houve sessão concluída', async () => {
      const learning = useLearningStore()
      learning.rememberTopics([topic])
      learning.skipDiagnostic(topic.id)
      await learning.start(topic.id)
      expect(getSessionPlan.mock.lastCall![0]).not.toHaveProperty('entry')

      learning.abandon(topic.id)
      await learning.submitDiagnostic(topic.id, { kind: 'ANSWERED', answers: [] })
      learning.progress[topic.id] = progressAfterOneSession
      await learning.start(topic.id)
      expect(getSessionPlan.mock.lastCall![0]).not.toHaveProperty('entry')
    })

    it('escolher a entrada sugerida limpa a escolha manual', async () => {
      const learning = useLearningStore()
      await learning.submitDiagnostic(topic.id, { kind: 'ANSWERED', answers: [] })
      learning.chooseEntry(topic.id, 'ADVANCED')
      expect(learning.diagnosticFor(topic.id)?.chosenEntry).toBe('ADVANCED')
      learning.chooseEntry(topic.id, 'PARTIAL')
      expect(learning.diagnosticFor(topic.id)?.chosenEntry).toBeUndefined()
    })

    it('resetDiagnostic descarta a sessão em andamento e é recusado depois de sessão concluída', async () => {
      const learning = useLearningStore()
      learning.rememberTopics([topic])
      await learning.submitDiagnostic(topic.id, { kind: 'ANSWERED', answers: [] })
      await learning.start(topic.id)
      expect(learning.resetDiagnostic(topic.id)).toBe(true)
      expect(learning.diagnosticFor(topic.id)).toBeNull()
      expect(learning.sessions[topic.id]).toBeUndefined()

      await learning.submitDiagnostic(topic.id, { kind: 'ANSWERED', answers: [] })
      learning.progress[topic.id] = progressAfterOneSession
      expect(learning.resetDiagnostic(topic.id)).toBe(false)
      expect(learning.diagnosticFor(topic.id)).not.toBeNull()
    })

    it('estado salvo sem diagnostics não quebra e a chave antiga do navegador some', async () => {
      localStorage.setItem('apex-student-learning', '{}')
      localStorage.setItem(
        'apex-student-learning:user-a',
        JSON.stringify({ topics: {}, progress: {}, sessions: {}, errorLog: [], history: [] }),
      )
      const learning = useLearningStore()
      learning.$reset()
      await learning.hydrate()
      expect(learning.diagnostics).toEqual({})
      expect(localStorage.getItem('apex-student-learning')).toBeNull()
    })
  })

  // --- F8: acerto no chute --------------------------------------------------

  describe('acerto no chute', () => {
    it('setScore limita os chutes aos acertos e cria rascunhos de erro e de chute', async () => {
      const learning = useLearningStore()
      learning.rememberTopics([topic])
      await learning.start(topic.id)

      learning.setScore(topic.id, 5, 3, 9)
      const session = learning.sessions[topic.id]!
      expect(session.guessed).toBe(3)
      expect(session.errors.filter((e) => !e.answeredCorrectly)).toHaveLength(2)
      const guesses = session.errors.filter((e) => e.answeredCorrectly)
      expect(guesses).toHaveLength(3)
      expect(guesses.every((e) => e.type === 'chute')).toBe(true)

      // Acertos caem: os chutes acompanham.
      learning.setScore(topic.id, 5, 1)
      expect(learning.sessions[topic.id]!.guessed).toBe(1)
      expect(learning.sessions[topic.id]!.errors).toHaveLength(5)
    })

    it('finish envia guessed e guarda o acerto no chute no caderno mesmo em branco', async () => {
      completeMyLearningSession.mockResolvedValue(progressAfterOneSession)
      const learning = useLearningStore()
      learning.rememberTopics([topic])
      await learning.start(topic.id)
      practiced(learning, topic.id, 4, 3, 1)
      await learning.finish(topic.id, 3)

      expect(completeMyLearningSession).toHaveBeenCalledWith(
        expect.objectContaining({ correct: 3, total: 4, guessed: 1 }),
      )
      expect(learning.errorLog).toEqual([
        expect.objectContaining({ type: 'chute', answeredCorrectly: true }),
      ])
      expect(learning.history[0]).toMatchObject({ guessed: 1 })
    })

    it('sessão antiga sem guessed conta como 0', async () => {
      completeMyLearningSession.mockResolvedValue(progressAfterOneSession)
      const learning = useLearningStore()
      learning.rememberTopics([topic])
      await learning.start(topic.id)
      delete learning.sessions[topic.id]!.guessed
      learning.setScore(topic.id, 2, 2)
      expect(learning.sessions[topic.id]!.guessed).toBe(0)
      await learning.finish(topic.id, 4)
      expect(completeMyLearningSession).toHaveBeenCalledWith(
        expect.objectContaining({ guessed: 0 }),
      )
    })
  })

  describe('rascunho local por conta', () => {
    it('não mostra o rascunho de outra conta e relê o da conta logada', async () => {
      const learning = useLearningStore()
      learning.$reset()
      await learning.hydrate()
      learning.rememberTopics([topic])

      useAuthStore().user = { id: 'user-b' } as never
      learning.clear()
      await Promise.resolve()
      expect(learning.status).toBe('ready')
      expect(learning.topics).toEqual({})

      useAuthStore().user = { id: 'user-a' } as never
      await learning.load()
      expect(learning.topics[topic.id]).toMatchObject({ topic: 'Regra de três' })
    })

    it('falha ao gravar marca saveFailed', async () => {
      const learning = useLearningStore()
      learning.$reset()
      await learning.hydrate()
      vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
        throw new Error('quota')
      })
      expect(await learning.saveNow()).toBe(false)
      expect(learning.saveFailed).toBe(true)
    })
  })
})
