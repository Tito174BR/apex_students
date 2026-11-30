import { defineStore } from 'pinia'
import {
  PERSONAL_OBJECTIVE_FOCUS,
  PERSONAL_OBJECTIVE_LABEL,
  isPersonalGoal,
} from '@/lib/personalTopics'
import { api } from '@/lib/api'
import { useLearningStore } from '@/stores/learning'
import { useTutorStore } from '@/stores/tutor'
import { GOAL_OPTIONS } from '@/lib/onboardingOptions'

export type StudyGoal =
  'enem' | 'vestibular' | 'concurso' | 'faculdade-pos' | 'tecnico' | 'reforco' | 'livre'
export type WeeklyHours = 'ate3' | '3a7' | '7a14' | 'mais14'
export type TimeToAchieve = 'menos1mes' | '1a3meses' | '3a6meses' | '6a12meses' | 'mais1ano'
// Tema do segundo ambiente (tipo trocar de idioma no Duolingo) — o principal
// sempre usa a identidade visual padrão do produto (sky/azul/ciano).
export type SecondaryPalette = 'rose' | 'emerald'
// Tema de cada objetivo. 'sky' é a identidade padrão (azul) e pode se repetir.
export type ObjectivePalette = 'sky' | SecondaryPalette

export interface OnboardingAnswers {
  name: string
  // Dá pra estudar pra mais de uma coisa ao mesmo tempo (tipo Duolingo com
  // vários idiomas) — por ora só configuramos o `primaryGoal` no onboarding;
  // os outros ficam guardados pra configurar depois, dentro do app.
  goals: StudyGoal[]
  primaryGoal: StudyGoal | null
  hasTargetGoal: boolean | null
  targetGoalOption: string | null
  courseOption: string | null
  weeklyHours: WeeklyHours | null
  timeToAchieve: TimeToAchieve | null
  focusOption: string | null
  subjects: string[]
  subjectTopics: Record<string, string[]>
}

// Um objetivo = tipo (ENEM, técnico…) + foco (curso, concurso ou prova), com
// plano e trilha próprios — dá pra ter, por exemplo, dois cursos técnicos.
// Quem decide se um objetivo novo pode entrar (limite, duplicado, foco
// obrigatório) é o backend (core/study/objectives.ts).
export interface Objective {
  id: string
  goal: StudyGoal
  /** Curso (técnico/faculdade), concurso ou prova (vestibular). */
  focusId: string | null
  /** Nome do foco pra exibir, ex.: "Técnico em Segurança do Trabalho". */
  focusLabel: string
  subjects: string[]
  subjectTopics: Record<string, string[]>
  /** Objetivos marcados no onboarding mas ainda sem plano ficam `false`. */
  configured: boolean
  /** Tema do ambiente desse objetivo (pode repetir entre objetivos). */
  palette: ObjectivePalette
  createdAt: string
}

export type NewObjectiveInput = Pick<Objective, 'goal' | 'focusId' | 'focusLabel'> &
  Partial<Pick<Objective, 'subjects' | 'subjectTopics' | 'palette'>>

/** Ordem em que as cores entram nos objetivos novos (azul é a identidade do primeiro). */
const PALETTE_CYCLE: readonly ObjectivePalette[] = ['sky', 'rose', 'emerald']

const STORAGE_KEY = 'apex-student-onboarding'
const SAVE_DELAY_MS = 800
let saveTimer: ReturnType<typeof setTimeout> | null = null

/** Plano no formato que o backend guarda (PUT /study/plan). */
export interface StudyPlanPayload {
  answers: OnboardingAnswers
  objectives: Objective[]
  excludedDisciplines: Record<string, string[]>
  activeObjectiveId: string | null
}

function newObjectiveId(): string {
  return `obj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function focusFromAnswers(goal: StudyGoal, answers: OnboardingAnswers): string | null {
  if (goal === 'tecnico' || goal === 'faculdade-pos') return answers.courseOption
  if (goal === 'concurso') return answers.focusOption
  if (goal === 'vestibular') return answers.targetGoalOption
  return null
}

// O onboarding configura só o objetivo principal; os outros tipos marcados
// viram objetivos "a configurar".
function objectivesFromAnswers(answers: OnboardingAnswers): Objective[] {
  if (!answers.primaryGoal) return []
  const now = new Date().toISOString()
  // "Aprender por conta própria" e "Reforço escolar" são o conteúdo próprio (BR-PERSONAL-009):
  // viram um único objetivo pronto, sem escolher matérias (o conteúdo vem do Agent).
  const personal = (): Pick<Objective, 'focusId' | 'focusLabel' | 'configured'> => ({
    focusId: PERSONAL_OBJECTIVE_FOCUS,
    focusLabel: PERSONAL_OBJECTIVE_LABEL,
    configured: true,
  })
  const primaryIsPersonal = isPersonalGoal(answers.primaryGoal)
  const primary: Objective = {
    id: `obj-${answers.primaryGoal}`,
    goal: answers.primaryGoal,
    focusId: focusFromAnswers(answers.primaryGoal, answers),
    focusLabel: '',
    subjects: primaryIsPersonal ? [] : [...answers.subjects],
    subjectTopics: primaryIsPersonal ? {} : { ...answers.subjectTopics },
    configured: true,
    palette: 'sky',
    createdAt: now,
    ...(primaryIsPersonal ? personal() : {}),
  }
  // Os dois tipos pessoais juntos (livre + reforço) viram um objetivo só.
  const others = answers.goals
    .filter((goal) => goal !== answers.primaryGoal)
    .filter((goal) => !(isPersonalGoal(goal) && primaryIsPersonal))
    .filter(
      (goal, index, list) => !isPersonalGoal(goal) || list.findIndex(isPersonalGoal) === index,
    )
    .map((goal) => ({
      id: `obj-${goal}`,
      goal,
      focusId: null as string | null,
      focusLabel: '',
      subjects: [] as string[],
      subjectTopics: {} as Record<string, string[]>,
      configured: false,
      palette: 'rose' as ObjectivePalette,
      createdAt: now,
      ...(isPersonalGoal(goal) ? personal() : {}),
    }))
  return [primary, ...others]
}

export function goalLabel(goal: string | null | undefined): string {
  return GOAL_OPTIONS.find((g) => g.id === goal)?.label ?? ''
}

export function goalIcon(goal: string | null | undefined): string {
  return GOAL_OPTIONS.find((g) => g.id === goal)?.icon ?? 'bi-flag'
}

function defaultAnswers(): OnboardingAnswers {
  return {
    name: '',
    goals: [],
    primaryGoal: null,
    hasTargetGoal: null,
    targetGoalOption: null,
    courseOption: null,
    weeklyHours: null,
    timeToAchieve: null,
    focusOption: null,
    subjects: [],
    subjectTopics: {},
  }
}

interface PersistedState {
  step: number
  answers: OnboardingAnswers
  completed: boolean
  /** Legado (antes dos objetivos): ambiente ativo por tipo. */
  activeGoal?: StudyGoal | null
  secondaryPalette: SecondaryPalette
  excludedDisciplines?: Record<string, string[]>
  objectives?: Objective[]
  activeObjectiveId?: string | null
  /** Conta dona do plano guardado neste navegador. */
  ownerId?: string | null
}

export const useOnboardingStore = defineStore('onboarding', {
  state: () => ({
    step: 0,
    answers: defaultAnswers(),
    completed: false,
    // Preenchido quando a pessoa chega aqui vinda de um login com Google sem
    // conta ainda — o passo final da conta usa isso pra já deixar o e-mail
    // pronto em vez de pedir de novo.
    prefillEmail: '',
    // Qual "ambiente" (objetivo) está sendo visto agora no dashboard. `null`
    // significa "o principal" — só vira um StudyGoal explícito quando a
    // pessoa troca de ambiente pela sidebar.
    objectives: [] as Objective[],
    // Objetivo (ambiente) visto agora. `null` = o principal (o primeiro).
    activeObjectiveId: null as string | null,
    secondaryPalette: 'rose' as SecondaryPalette,
    // Disciplinas que a pessoa tirou da trilha, por id de objetivo. Quem aplica a
    // regra (e não deixa remover todas) é o backend (core/study/plan-curriculum.ts).
    excludedDisciplines: {} as Record<string, string[]>,
    // Conta dona do plano (o plano vive no backend; aqui é cópia local).
    ownerId: null as string | null,
    // Sincronização com o backend: o painel mostra skeleton até `planReady`.
    planReady: false,
    planSyncing: false,
    /** O plano da conta não carregou (o painel mostra o aviso com "Tentar de novo"). */
    planError: false,
    saveError: '',
  }),
  getters: {
    // O ambiente principal nunca precisa ser selecionado explicitamente.
    primaryObjective: (state): Objective | null => state.objectives[0] ?? null,
    currentObjective(state): Objective | null {
      return (
        state.objectives.find((o) => o.id === state.activeObjectiveId) ??
        state.objectives[0] ??
        null
      )
    },
    isPrimaryActive(): boolean {
      return !this.currentObjective || this.currentObjective.id === this.objectives[0]?.id
    },
    currentGoal(): StudyGoal | null {
      return this.currentObjective?.goal ?? this.answers.primaryGoal
    },
    /** Nome do objetivo: o foco ("Técnico em Informática") ou o tipo ("ENEM"). */
    objectiveLabel:
      () =>
      (objective: Objective | null | undefined): string =>
        objective ? objective.focusLabel || goalLabel(objective.goal) : '',
    /**
     * O assunto está na trilha desse objetivo? Usa a lista de objetivos do
     * assunto; em dados antigos, o objetivo/tipo que o registrou (e, sem
     * nada, o principal).
     */
    topicBelongsTo(state) {
      return (topic: { objectives?: string[]; goal?: string } | undefined, objectiveId: string) => {
        if (!topic) return false
        if (topic.objectives?.length) return topic.objectives.includes(objectiveId)
        const legacy =
          state.objectives.find((o) => o.id === topic.goal) ??
          state.objectives.find((o) => o.goal === topic.goal) ??
          state.objectives[0]
        return legacy?.id === objectiveId
      }
    },
    /** Acha o objetivo por id ou, em dados antigos, pelo tipo. */
    objectiveByRef:
      (state) =>
      (ref: string | null | undefined): Objective | null =>
        state.objectives.find((o) => o.id === ref) ??
        state.objectives.find((o) => o.goal === ref) ??
        null,
    excludedFor:
      (state) =>
      (goal: string | null): string[] =>
        (goal && state.excludedDisciplines[goal]) || [],
  },
  actions: {
    applyGooglePrefill(profile: { name?: string; email: string }): void {
      if (profile.name?.trim() && !this.answers.name.trim()) this.answers.name = profile.name.trim()
      this.prefillEmail = profile.email
      this.persist()
    },

    // Guarda o progresso no localStorage pra quem recarregar a página não
    // perder o que já respondeu (é só rascunho, nada sensível — a senha da
    // conta nunca passa por aqui, fica só em memória no componente).
    // NOTE: isso também é o que mantém o plano vivo depois do onboarding
    // terminar — ainda não existe persistência real de perfil no backend
    // (ver docs/CURRENT_STATE.md), então sem isso o dashboard perderia tudo
    // a cada reload.
    persist(): void {
      try {
        const payload: PersistedState = {
          step: this.step,
          answers: this.answers,
          completed: this.completed,
          secondaryPalette: this.secondaryPalette,
          excludedDisciplines: this.excludedDisciplines,
          objectives: this.objectives,
          activeObjectiveId: this.activeObjectiveId,
          ownerId: this.ownerId,
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
      } catch {
        // ignora se localStorage não estiver disponível
      }
      this.scheduleSave()
    },

    planPayload(): StudyPlanPayload {
      return {
        answers: this.answers,
        objectives: this.objectives,
        excludedDisciplines: this.excludedDisciplines,
        activeObjectiveId: this.activeObjectiveId,
      }
    },

    /** Salva no backend logo depois da última mudança (só plano concluído e com dono). */
    scheduleSave(): void {
      if (!this.completed || !this.ownerId || !this.objectives.length) return
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = setTimeout(() => void this.saveNow(), SAVE_DELAY_MS)
    },

    async saveNow(): Promise<boolean> {
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = null
      if (!this.completed || !this.ownerId || !this.objectives.length) return false
      try {
        await api.saveStudyPlan(this.planPayload())
        this.saveError = ''
        return true
      } catch (error) {
        this.saveError = error instanceof Error ? error.message : 'Não foi possível salvar o plano.'
        return false
      }
    },

    applyServerPlan(plan: Partial<StudyPlanPayload>, ownerId: string): void {
      this.answers = { ...defaultAnswers(), ...plan.answers }
      this.objectives = plan.objectives ?? []
      this.excludedDisciplines = plan.excludedDisciplines ?? {}
      this.activeObjectiveId = plan.activeObjectiveId ?? null
      this.completed = this.objectives.length > 0
      this.step = 0
      this.ownerId = ownerId
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            ...this.planPayload(),
            step: 0,
            completed: this.completed,
            ownerId,
            secondaryPalette: this.secondaryPalette,
          }),
        )
      } catch {
        // ignora
      }
    },

    /**
     * Liga o plano à conta logada. O backend é a fonte: se a conta já tem
     * plano, ele substitui o local. Sem plano no servidor, um plano local da
     * mesma conta (ou sem dono, de antes da sincronização) é enviado; plano
     * de outra conta é descartado junto com o progresso local dela.
     * Devolve true quando a conta tem plano.
     */
    async syncWithAccount(userId: string): Promise<boolean> {
      if (this.planSyncing) return this.completed
      this.planSyncing = true
      this.planError = false
      // Cópia local da mesma conta aparece na hora; senão, skeleton até o backend responder.
      this.planReady = this.completed && this.ownerId === userId
      try {
        const { plan } = await api.getStudyPlan()
        const otherAccount = this.ownerId !== null && this.ownerId !== userId
        if (otherAccount) this.forgetAccountLocalData()
        if (plan) {
          this.applyServerPlan(plan.plan as Partial<StudyPlanPayload>, userId)
        } else if (!otherAccount && this.completed && this.objectives.length) {
          this.ownerId = userId
          this.persist()
          await this.saveNow()
        } else {
          // Rascunho do onboarding em andamento (sem plano ainda) é mantido.
          if (this.completed) this.reset()
          this.ownerId = userId
        }
        return this.completed
      } catch {
        // Sem resposta do backend o plano não é confirmado: o painel avisa e
        // oferece tentar de novo (nada de seguir com dado local não confirmado).
        this.planError = true
        return false
      } finally {
        this.planSyncing = false
        this.planReady = true
      }
    },

    /** Outra conta entrou neste navegador: descarta o que era da anterior. */
    forgetAccountLocalData(): void {
      this.reset()
      useLearningStore().clear()
      const tutor = useTutorStore()
      tutor.reset()
      void tutor.load()
    },

    restore(): void {
      try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (!raw) return
        const parsed = JSON.parse(raw) as Partial<PersistedState>
        this.step = parsed.step ?? 0
        this.answers = { ...defaultAnswers(), ...parsed.answers }
        this.completed = parsed.completed ?? false
        this.secondaryPalette = parsed.secondaryPalette ?? 'rose'
        this.excludedDisciplines = parsed.excludedDisciplines ?? {}
        this.objectives = parsed.objectives ?? []
        this.activeObjectiveId = parsed.activeObjectiveId ?? null
        this.ownerId = parsed.ownerId ?? null
        // Objetivos de antes do tema por objetivo: o principal fica azul e os
        // outros herdam a antiga paleta secundária.
        this.objectives = this.objectives.map((o, index) => ({
          ...o,
          palette: o.palette ?? (index === 0 ? 'sky' : this.secondaryPalette),
        }))
        // Dados de antes dos objetivos (um ambiente por tipo): migra.
        if (!parsed.objectives && this.answers.primaryGoal) {
          this.objectives = objectivesFromAnswers(this.answers).map((o, index) => ({
            ...o,
            palette: index === 0 ? 'sky' : this.secondaryPalette,
          }))
          const legacyActive = parsed.activeGoal
          this.activeObjectiveId = legacyActive ? `obj-${legacyActive}` : null
          this.excludedDisciplines = Object.fromEntries(
            Object.entries(this.excludedDisciplines).map(([key, ids]) => [
              this.objectives.some((o) => o.id === key) ? key : `obj-${key}`,
              ids,
            ]),
          )
        }
      } catch {
        this.step = 0
        this.answers = defaultAnswers()
        this.completed = false
      }
    },

    setField<K extends keyof OnboardingAnswers>(key: K, value: OnboardingAnswers[K]): void {
      this.answers[key] = value
      this.persist()
    },

    toggleGoal(goal: StudyGoal): void {
      const list = this.answers.goals
      const index = list.indexOf(goal)
      if (index === -1) list.push(goal)
      else {
        list.splice(index, 1)
        if (this.answers.primaryGoal === goal) this.answers.primaryGoal = null
      }
      this.persist()
    },

    toggleSubject(subject: string): void {
      const list = this.answers.subjects
      const index = list.indexOf(subject)
      if (index === -1) list.push(subject)
      else list.splice(index, 1)
      this.persist()
    },

    setActiveObjective(id: string | null): void {
      this.activeObjectiveId = id && id !== this.objectives[0]?.id ? id : null
      this.persist()
    },

    /** Recebe um objetivo já validado pelo backend (POST /onboarding/objectives/validate). */
    addObjective(input: NewObjectiveInput): Objective {
      const objective: Objective = {
        id: newObjectiveId(),
        goal: input.goal,
        focusId: input.focusId,
        focusLabel: input.focusLabel,
        subjects: input.subjects ?? [],
        subjectTopics: input.subjectTopics ?? {},
        configured: true,
        palette: input.palette ?? 'sky',
        createdAt: new Date().toISOString(),
      }
      this.objectives.push(objective)
      this.activeObjectiveId = objective.id
      // Primeiro objetivo criado no app (cadastro pulou o plano): agora há plano pra salvar.
      this.completed = true
      this.persist()
      return objective
    },

    /**
     * Todo o conteúdo importado/personalizado vive num objetivo próprio (`livre` + foco reservado),
     * com a próxima cor do ciclo que ainda não está em uso. Chamado quando a pessoa vai para a
     * trilha depois de importar; se o objetivo já existe, só o ativa (mantém a cor).
     */
    ensurePersonalObjective(): Objective {
      const existing = this.objectives.find((o) => o.focusId === PERSONAL_OBJECTIVE_FOCUS)
      if (existing) {
        this.setActiveObjective(existing.id)
        return existing
      }
      const used = new Set(this.objectives.map((o) => o.palette))
      const palette =
        PALETTE_CYCLE.find((id) => !used.has(id)) ??
        PALETTE_CYCLE[this.objectives.length % PALETTE_CYCLE.length]!
      return this.addObjective({
        goal: 'livre',
        focusId: PERSONAL_OBJECTIVE_FOCUS,
        focusLabel: PERSONAL_OBJECTIVE_LABEL,
        palette,
      })
    },

    /** Configura um objetivo que veio do onboarding sem plano. */
    configureObjective(id: string, input: Omit<NewObjectiveInput, 'goal'>): void {
      const objective = this.objectives.find((o) => o.id === id)
      if (!objective) return
      Object.assign(objective, {
        focusId: input.focusId,
        focusLabel: input.focusLabel,
        subjects: input.subjects ?? [],
        subjectTopics: input.subjectTopics ?? {},
        configured: true,
        palette: input.palette ?? objective.palette,
      })
      this.persist()
    },

    /** O principal não sai (é o plano do onboarding). */
    removeObjective(id: string): void {
      if (id === this.objectives[0]?.id) return
      this.objectives = this.objectives.filter((o) => o.id !== id)
      delete this.excludedDisciplines[id]
      if (this.activeObjectiveId === id) this.activeObjectiveId = null
      this.persist()
    },

    setObjectivePalette(id: string, palette: ObjectivePalette): void {
      const objective = this.objectives.find((o) => o.id === id)
      if (!objective) return
      objective.palette = palette
      this.persist()
    },

    setFocusLabel(id: string, label: string): void {
      const objective = this.objectives.find((o) => o.id === id)
      if (!objective || objective.focusLabel === label) return
      objective.focusLabel = label
      this.persist()
    },

    excludeDiscipline(goal: string, disciplineId: string): void {
      const list = this.excludedDisciplines[goal] ?? []
      if (!list.includes(disciplineId)) this.excludedDisciplines[goal] = [...list, disciplineId]
      this.persist()
    },

    restoreDiscipline(goal: string, disciplineId: string): void {
      this.excludedDisciplines[goal] = (this.excludedDisciplines[goal] ?? []).filter(
        (id) => id !== disciplineId,
      )
      this.persist()
    },

    setSecondaryPalette(palette: SecondaryPalette): void {
      this.secondaryPalette = palette
      this.persist()
    },

    goToStep(index: number): void {
      this.step = Math.max(0, index)
      this.persist()
    },

    // Marca o onboarding como concluído mas mantém as respostas persistidas
    // (o dashboard depende delas) — só `reset()` realmente descarta tudo.
    // Com a conta já criada/logada, o plano vai pro backend na hora.
    async finish(ownerId: string | null = null): Promise<boolean> {
      this.completed = true
      this.objectives = objectivesFromAnswers(this.answers)
      this.activeObjectiveId = null
      if (ownerId) this.ownerId = ownerId
      this.persist()
      return this.saveNow()
    },

    reset(): void {
      this.step = 0
      this.answers = defaultAnswers()
      this.completed = false
      this.prefillEmail = ''
      this.objectives = []
      this.activeObjectiveId = null
      this.secondaryPalette = 'rose'
      this.excludedDisciplines = {}
      this.ownerId = null
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = null
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {
        // ignora
      }
    },
  },
})
