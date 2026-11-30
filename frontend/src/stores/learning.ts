import type { PersonalTopic } from '@/lib/api'
import {
  isPersonalTopicId,
  personalProgress,
  personalTopicRef,
  personalUuid,
} from '@/lib/personalTopics'
import { defineStore } from 'pinia'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'
import { useHeartsStore } from '@/stores/hearts'
import type {
  Confidence,
  DiagnosticInput,
  DiagnosticQuestion,
  EntryPoint,
  Placement,
  SessionPlan,
  SessionRecord,
  SessionStep,
  SessionTopicRef,
  StarterTopic,
  TopicProgress,
} from '@/types/api'

// Estado de aprendizagem do estudante. A autoridade do progresso é o
// servidor: a conclusão de sessão vai para POST /users/me/learning/session-outcomes
// (idempotente) e trilha, resumo e próxima atividade são calculados lá
// (ADR 003). O que ainda não tem endpoint — sessão em andamento, diagnóstico,
// caderno de erros e a cópia do progresso devolvido — fica como rascunho
// local, separado por conta e apagado na troca de conta.

/** Chave antiga, sem separação por conta: apagada ao carregar. */
const LEGACY_STORAGE_KEY = 'apex-student-learning'
const STORAGE_PREFIX = 'apex-student-learning:'
let storageKey: string | null = null

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

export type ErrorType = 'nao-sabia' | 'interpretei' | 'distracao' | 'chute'

export interface ErrorEntry {
  id: string
  topicId: string
  question: string
  why: string
  rule: string
  type: ErrorType | null
  createdAt: string
  /**
   * Acerto no chute: a questão foi acertada, mas sem certeza. Entra no
   * caderno com o tipo "chute" (ensinar, não passar — docs/pedagogia).
   */
  answeredCorrectly?: boolean
  /** Resposta que a pessoa deu ("B) texto" ou "Não sei") e a correta, quando o erro veio de um questionário. */
  given?: string
  correctAnswer?: string
}

/** Diagnóstico inicial de um assunto. O posicionamento é calculado pelo backend. */
export interface TopicDiagnostic {
  status: 'DONE' | 'SKIPPED'
  placement?: Placement
  /** Entrada escolhida pelo aluno quando ele discorda da sugerida. */
  chosenEntry?: EntryPoint
  takenAt: string
}

export interface KnownTopic extends SessionTopicRef {
  disciplineId: string
  /** Legado: primeiro objetivo (ou tipo, em dados antigos) que registrou o assunto. */
  goal?: string
  /**
   * Objetivos cuja trilha tem esse assunto. Um assunto pode estar em vários
   * (conteúdo em comum) — o progresso é por assunto, então vale pra todos.
   */
  objectives?: string[]
  /** Quantas vezes a sessão do assunto foi aberta (ordena "mais acessados"). */
  opens?: number
  lastOpenedAt?: string
}

/** Nota da sessão que conta para o progresso do assunto (ver `ActiveSession.practice`). */
export function progressScore(session: ActiveSession): {
  total: number
  correct: number
  guessed: number
} {
  return (
    session.practice ?? {
      total: session.total,
      correct: session.correct,
      guessed: session.guessed ?? 0,
    }
  )
}

export interface ActiveSession {
  topic: KnownTopic
  plan: SessionPlan
  stepIndex: number
  completedSteps: string[]
  status: 'ACTIVE' | 'PAUSED'
  startedAt: string
  elapsedSeconds: number
  /** Texto livre por etapa (aquecimento, exemplos, revisão). */
  notes: Record<string, string>
  skeleton: { concept: string; example: string; pitfall: string }
  /** Material gerado pelo tutor por etapa. */
  assists: Record<string, string>
  correct: number
  total: number
  /** Desses acertos, quantos foram chute (0 ≤ guessed ≤ correct). Dados antigos: ausente = 0. */
  guessed?: number
  /** Um rascunho por erro e um por acerto no chute; vai pro caderno ao concluir. */
  errors: ErrorEntry[]
  /**
   * Nota que vai ao servidor ao concluir: só os blocos de questões de prática. O pré-teste e o
   * aquecimento medem o que a pessoa ainda não sabe e não entram (derrubariam o domínio do assunto).
   * Sessões antigas (sem este campo) seguem usando o placar inteiro.
   */
  practice?: { total: number; correct: number; guessed: number }
  /** Mantido entre retentativas para o backend não duplicar a conclusão. */
  completionIdempotencyKey?: string
}

export interface LearningData {
  topics: Record<string, KnownTopic>
  progress: Record<string, TopicProgress>
  sessions: Record<string, ActiveSession>
  errorLog: ErrorEntry[]
  /** Sessões concluídas (alimenta tempo total, sequência e heatmap). */
  history: SessionRecord[]
  diagnostics: Record<string, TopicDiagnostic>
}

interface LearningState extends LearningData {
  /** Carga do estado da conta: as telas de estudo só funcionam com 'ready'. */
  status: LoadStatus
  /** A última gravação falhou (a tela avisa; tenta de novo na próxima mudança). */
  saveFailed: boolean
}

export const LEARNING_UNAVAILABLE = 'Não foi possível carregar seus estudos agora.'

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export const useLearningStore = defineStore('learning', {
  state: (): LearningState => ({
    topics: {},
    progress: {},
    sessions: {},
    errorLog: [],
    history: [],
    diagnostics: {},
    status: 'idle',
    saveFailed: false,
  }),

  getters: {
    sessionFor: (state) => (topicId: string) => state.sessions[topicId] ?? null,
    progressFor: (state) => (topicId: string) => state.progress[topicId] ?? null,
    /**
     * Mostra o diagnóstico na primeira abertura do assunto: sem diagnóstico
     * feito/pulado, sem sessão concluída e sem sessão em andamento.
     */
    needsDiagnostic: (state) => (topicId: string) =>
      !state.diagnostics[topicId] &&
      !(state.progress[topicId]?.sessions ?? 0) &&
      !state.sessions[topicId],
    diagnosticFor: (state) => (topicId: string) => state.diagnostics[topicId] ?? null,
    dueReviewIds: (state) => (now: Date) =>
      Object.values(state.progress)
        .filter((p) => p.nextReviewAt !== null && Date.parse(p.nextReviewAt) <= now.getTime())
        .map((p) => p.topicId),
  },

  actions: {
    /** Ao entrar no app. */
    hydrate(): Promise<void> {
      return this.load()
    },

    /** Lê o rascunho local da conta logada (sem conta, começa vazio). */
    async load(): Promise<void> {
      if (this.status === 'loading') return
      this.status = 'loading'
      const userId = useAuthStore().user?.id
      storageKey = userId ? `${STORAGE_PREFIX}${userId}` : null
      try {
        localStorage.removeItem(LEGACY_STORAGE_KEY)
        const raw = storageKey ? localStorage.getItem(storageKey) : null
        const saved = (raw ? JSON.parse(raw) : {}) as Partial<LearningData>
        this.topics = saved.topics ?? {}
        this.progress = saved.progress ?? {}
        this.sessions = saved.sessions ?? {}
        this.errorLog = saved.errorLog ?? []
        this.history = saved.history ?? []
        this.diagnostics = saved.diagnostics ?? {}
      } catch {
        // rascunho corrompido ou localStorage indisponível: começa do zero
      }
      this.status = 'ready'
    },

    data(): LearningData {
      return {
        topics: this.topics,
        progress: this.progress,
        sessions: this.sessions,
        errorLog: this.errorLog,
        history: this.history,
        diagnostics: this.diagnostics,
      }
    },

    persist() {
      void this.saveNow()
    },

    async saveNow(): Promise<boolean> {
      if (this.status !== 'ready' || !storageKey) return false
      try {
        localStorage.setItem(storageKey, JSON.stringify(this.data()))
        this.saveFailed = false
        return true
      } catch {
        // aba anônima ou cota cheia
        this.saveFailed = true
        return false
      }
    },

    /** Troca de conta: descarta o que estava em memória e relê o rascunho da conta logada. */
    clear() {
      storageKey = null
      this.$reset()
      void this.load()
    },

    ensureReady() {
      if (this.status !== 'ready') throw new Error(LEARNING_UNAVAILABLE)
    },

    /** Assuntos pessoais: registra e traz o progresso do servidor (a fonte é o servidor). */
    rememberPersonalTopics(items: PersonalTopic[]) {
      // A lista do servidor é a verdade: assunto pessoal apagado sai daqui também (e dos recentes).
      const alive = new Set(items.map((item) => personalTopicRef(item).id))
      for (const id of Object.keys(this.topics))
        if (id.startsWith('personal:') && !alive.has(id)) this.forgetTopic(id, false)
      for (const item of items) {
        const ref = personalTopicRef(item)
        this.topics[ref.id] = { ...this.topics[ref.id], ...ref }
        if (item.sessions > 0) this.progress[ref.id] = personalProgress(item)
        else delete this.progress[ref.id]
      }
      this.persist()
    },

    /**
     * Tira o assunto da lista de acessados recentemente. Assunto pessoal some por inteiro (sessão e
     * progresso incluídos); o do catálogo só deixa de aparecer nos recentes.
     */
    forgetTopic(topicId: string, save = true) {
      if (topicId.startsWith('personal:')) {
        delete this.topics[topicId]
        delete this.progress[topicId]
        delete this.sessions[topicId]
      } else if (this.topics[topicId]) {
        this.topics[topicId] = { ...this.topics[topicId]!, lastOpenedAt: undefined, opens: 0 }
      }
      if (save) this.persist()
    },

    /** O dashboard registra os assuntos do plano pra página de estudo achá-los num reload. */
    rememberTopics(items: StarterTopic[], goal?: string) {
      for (const item of items) {
        const previous = this.topics[item.id]
        const objectives = new Set(previous?.objectives ?? [])
        if (goal) objectives.add(goal)
        this.topics[item.id] = {
          ...previous,
          id: item.id,
          topic: item.topic,
          discipline: item.discipline,
          disciplineId: item.disciplineId,
          goal: previous?.goal ?? goal,
          objectives: [...objectives],
        }
      }
      this.persist()
    },

    async start(topicId: string): Promise<ActiveSession> {
      this.ensureReady()
      const known = this.topics[topicId]
      if (known) {
        known.opens = (known.opens ?? 0) + 1
        known.lastOpenedAt = new Date().toISOString()
      }
      const existing = this.sessions[topicId]
      if (existing) {
        existing.status = 'ACTIVE'
        this.persist()
        return existing
      }
      const topic = this.topics[topicId]
      if (!topic) throw new Error('unknown topic')

      // Intercala só com assuntos que dividem algum objetivo com este.
      const owners = new Set(topic.objectives ?? (topic.goal ? [topic.goal] : []))
      const interleaveWith = Object.values(this.topics)
        .filter(
          (t) =>
            t.id !== topicId &&
            (t.objectives ?? (t.goal ? [t.goal] : [])).some((id) => owners.has(id)),
        )
        .map(({ id, topic: name, discipline }) => ({ id, topic: name, discipline }))
      // Primeira sessão depois de um diagnóstico feito: manda a entrada
      // (a escolhida pelo aluno vence a sugerida) e os conceitos a reforçar.
      // Diagnóstico pulado não manda nada — o roteiro fica como sempre foi.
      const completedSessions = this.progress[topicId]?.sessions ?? 0
      const diagnostic = this.diagnostics[topicId]
      const placement =
        completedSessions === 0 && diagnostic?.status === 'DONE' ? diagnostic.placement : undefined
      const entry = placement ? (diagnostic!.chosenEntry ?? placement.entry) : undefined
      const focusConcepts = placement?.gaps.map((g) => g.concept.name) ?? []
      const plan = await api.getSessionPlan({
        topic: { id: topic.id, topic: topic.topic, discipline: topic.discipline },
        completedSessions,
        dueReviews: this.dueReviewIds(new Date()).filter((id) => id !== topicId).length,
        interleaveWith,
        ...(entry ? { entry } : {}),
        ...(focusConcepts.length ? { focusConcepts } : {}),
      })

      const session: ActiveSession = {
        topic: {
          id: topic.id,
          topic: topic.topic,
          discipline: topic.discipline,
          disciplineId: topic.disciplineId,
        },
        plan,
        stepIndex: 0,
        completedSteps: [],
        status: 'ACTIVE',
        startedAt: new Date().toISOString(),
        elapsedSeconds: 0,
        notes: {},
        skeleton: { concept: '', example: '', pitfall: '' },
        assists: {},
        correct: 0,
        total: 0,
        guessed: 0,
        errors: [],
        practice: { total: 0, correct: 0, guessed: 0 },
      }
      this.sessions[topicId] = session
      this.persist()
      return session
    },

    /** Etapas ainda não concluídas (`except`: a que está aberta e vai ser concluída agora). */
    pendingSteps(topicId: string, except?: string): SessionStep[] {
      const session = this.sessions[topicId]
      if (!session) return []
      return session.plan.steps.filter(
        (step) => step.id !== except && !session.completedSteps.includes(step.id),
      )
    },

    goToStep(topicId: string, index: number) {
      const session = this.sessions[topicId]
      if (!session) return
      // O encerramento (índice = nº de etapas) só abre com todas as etapas concluídas.
      if (index >= session.plan.steps.length && this.pendingSteps(topicId).length) return
      session.stepIndex = Math.max(0, Math.min(index, session.plan.steps.length))
      this.persist()
    },

    completeStep(topicId: string) {
      const session = this.sessions[topicId]
      if (!session) return
      const step = session.plan.steps[session.stepIndex]
      if (step && !session.completedSteps.includes(step.id)) session.completedSteps.push(step.id)
      // Última etapa com outras em aberto: não encerra (a pessoa volta e conclui as que faltam).
      if (session.stepIndex >= session.plan.steps.length - 1 && this.pendingSteps(topicId).length) {
        this.persist()
        return
      }
      // stepIndex === steps.length é a tela de encerramento.
      session.stepIndex = Math.min(session.stepIndex + 1, session.plan.steps.length)
      this.persist()
    },

    setPaused(topicId: string, paused: boolean) {
      const session = this.sessions[topicId]
      if (!session) return
      session.status = paused ? 'PAUSED' : 'ACTIVE'
      this.persist()
    },

    tick(topicId: string, seconds: number, save: boolean) {
      const session = this.sessions[topicId]
      if (!session || session.status !== 'ACTIVE') return
      session.elapsedSeconds += seconds
      if (save) this.persist()
    },

    /**
     * Placar da sessão. Mantém um rascunho no caderno pra cada erro
     * (total − acertos) e pra cada acerto no chute (já com o tipo "chute").
     * Os chutes ficam limitados aos acertos e acompanham quando eles caem.
     */
    setScore(topicId: string, total: number, correct: number, guessed?: number) {
      const session = this.sessions[topicId]
      if (!session) return
      session.total = Math.max(0, Math.floor(total))
      session.correct = Math.max(0, Math.min(Math.floor(correct), session.total))
      session.guessed = Math.max(
        0,
        Math.min(Math.floor(guessed ?? session.guessed ?? 0), session.correct),
      )

      const draft = (answeredCorrectly: boolean): ErrorEntry => ({
        id: newId(),
        topicId,
        question: '',
        why: '',
        rule: '',
        type: answeredCorrectly ? 'chute' : null,
        createdAt: new Date().toISOString(),
        ...(answeredCorrectly ? { answeredCorrectly: true } : {}),
      })
      const wrong = session.errors.filter((e) => !e.answeredCorrectly)
      const guesses = session.errors.filter((e) => e.answeredCorrectly)
      while (wrong.length < session.total - session.correct) wrong.push(draft(false))
      while (guesses.length < session.guessed) guesses.push(draft(true))
      wrong.splice(session.total - session.correct)
      guesses.splice(session.guessed)
      session.errors = [...wrong, ...guesses]
      this.persist()
    },

    /**
     * Um bloco de questões corrigido pelo servidor entra no placar uma vez só (`${etapa}:scored`
     * nas anotações, então recarregar não soma de novo) e cada erro ou acerto no chute já cai no
     * caderno com a questão e a regra certa; só o "por que errei" fica para a pessoa escrever.
     */
    recordPracticeBlock(
      topicId: string,
      stepId: string,
      block: {
        total: number
        correct: number
        guessed: number
        /** Só os blocos de prática contam para a nota do assunto (pré-teste e aquecimento, não). */
        countsForProgress?: boolean
        entries: {
          question: string
          rule: string
          answeredCorrectly: boolean
          given?: string
          correctAnswer?: string
        }[]
      },
    ) {
      const session = this.sessions[topicId]
      const key = `${stepId}:scored`
      if (!session || session.notes[key]) return
      session.notes[key] = '1'
      if (block.countsForProgress) {
        const practice = session.practice ?? { total: 0, correct: 0, guessed: 0 }
        session.practice = {
          total: practice.total + block.total,
          correct: practice.correct + block.correct,
          guessed: practice.guessed + block.guessed,
        }
      }
      this.setScore(
        topicId,
        session.total + block.total,
        session.correct + block.correct,
        (session.guessed ?? 0) + block.guessed,
      )
      for (const answeredCorrectly of [false, true]) {
        const blanks = session.errors.filter(
          (e) => Boolean(e.answeredCorrectly) === answeredCorrectly && !e.question && !e.rule,
        )
        block.entries
          .filter((entry) => entry.answeredCorrectly === answeredCorrectly)
          .forEach((entry, index) => {
            const draft = blanks[index]
            if (draft) {
              draft.question = entry.question
              draft.rule = entry.rule
              if (entry.given) draft.given = entry.given
              if (entry.correctAnswer) draft.correctAnswer = entry.correctAnswer
            }
          })
      }
      this.persist()
    },

    abandon(topicId: string) {
      delete this.sessions[topicId]
      this.persist()
    },

    // --- Diagnóstico inicial -----------------------------------------------
    // O frontend coleta as respostas; quem decide a entrada é o backend
    // (POST /learning/diagnostic/placement). As questões não são guardadas.

    async loadDiagnosticQuestions(topicId: string): Promise<DiagnosticQuestion[]> {
      const topic = this.topics[topicId]
      if (!topic) throw new Error('unknown topic')
      const response = await api.getDiagnosticQuestions({
        id: topic.id,
        topic: topic.topic,
        discipline: topic.discipline,
      })
      useHeartsStore().set(response.hearts)
      return response.questions
    },

    async submitDiagnostic(topicId: string, input: DiagnosticInput): Promise<Placement> {
      const placement = await api.getPlacement(input)
      this.diagnostics[topicId] = { status: 'DONE', placement, takenAt: new Date().toISOString() }
      this.persist()
      return placement
    },

    declareNeverSeen(topicId: string): Promise<Placement> {
      return this.submitDiagnostic(topicId, { kind: 'NEVER_SEEN' })
    },

    skipDiagnostic(topicId: string) {
      this.diagnostics[topicId] = { status: 'SKIPPED', takenAt: new Date().toISOString() }
      this.persist()
    },

    chooseEntry(topicId: string, entry: EntryPoint) {
      const diagnostic = this.diagnostics[topicId]
      if (!diagnostic || diagnostic.status !== 'DONE') return
      diagnostic.chosenEntry = entry === diagnostic.placement?.entry ? undefined : entry
      this.persist()
    },

    /** "Refazer diagnóstico": só enquanto não houver sessão concluída do assunto. */
    resetDiagnostic(topicId: string): boolean {
      if ((this.progress[topicId]?.sessions ?? 0) > 0) return false
      delete this.diagnostics[topicId]
      // A sessão em andamento foi montada com a entrada antiga.
      delete this.sessions[topicId]
      this.persist()
      return true
    },

    async finish(topicId: string, confidence: Confidence): Promise<TopicProgress> {
      this.ensureReady()
      const session = this.sessions[topicId]
      if (!session) throw new Error('no active session')
      const completedAt = new Date().toISOString()
      session.completionIdempotencyKey ??= crypto.randomUUID()
      const score = progressScore(session)
      this.persist()
      // Assunto pessoal tem progresso próprio no servidor, fora do rank (BR-PERSONAL-006).
      const progress = isPersonalTopicId(topicId)
        ? personalProgress(
            await api.studyPersonalTopic(personalUuid(topicId), {
              confidence,
              correct: score.correct,
              total: score.total,
              guessed: score.guessed,
              idempotencyKey: session.completionIdempotencyKey,
            }),
          )
        : await api.completeMyLearningSession({
            idempotencyKey: session.completionIdempotencyKey,
            topicId: topicId.split(':').slice(-1)[0] ?? topicId,
            completedAt,
            minutes: Math.round((session.elapsedSeconds / 60) * 100) / 100,
            correct: score.correct,
            total: score.total,
            guessed: score.guessed,
            confidence,
          })
      this.progress[topicId] = progress
      this.history.push({
        topicId,
        disciplineId: session.topic.disciplineId,
        discipline: session.topic.discipline,
        completedAt,
        minutes: Math.round((session.elapsedSeconds / 60) * 10) / 10,
        correct: score.correct,
        total: score.total,
        guessed: score.guessed,
      })
      // Vai pro caderno o que tem algum registro — e todo acerto no chute,
      // mesmo em branco: ele ainda não prova que o conteúdo foi aprendido.
      this.errorLog.unshift(
        ...session.errors.filter(
          (e) =>
            e.answeredCorrectly || e.type || e.question.trim() || e.why.trim() || e.rule.trim(),
        ),
      )
      delete this.sessions[topicId]
      this.persist()
      return progress
    },
  },
})
