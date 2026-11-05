import { defineStore } from 'pinia'

export type StudyGoal =
  'enem' | 'vestibular' | 'concurso' | 'faculdade-pos' | 'tecnico' | 'reforco' | 'livre'
export type WeeklyHours = 'ate3' | '3a7' | '7a14' | 'mais14'
export type TimeToAchieve = 'menos1mes' | '1a3meses' | '3a6meses' | '6a12meses' | 'mais1ano'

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

const STORAGE_KEY = 'apex-student-onboarding'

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

export const useOnboardingStore = defineStore('onboarding', {
  state: () => ({
    step: 0,
    answers: defaultAnswers(),
    completed: false,
    // Preenchido quando a pessoa chega aqui vinda de um login com Google sem
    // conta ainda — o passo final da conta usa isso pra já deixar o e-mail
    // pronto em vez de pedir de novo.
    prefillEmail: '',
  }),
  actions: {
    applyGooglePrefill(profile: { name?: string; email: string }): void {
      if (profile.name?.trim() && !this.answers.name.trim()) this.answers.name = profile.name.trim()
      this.prefillEmail = profile.email
      this.persist()
    },

    // Guarda o progresso no localStorage pra quem recarregar a página não
    // perder o que já respondeu (é só rascunho, nada sensível — a senha da
    // conta nunca passa por aqui, fica só em memória no componente).
    persist(): void {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ step: this.step, answers: this.answers }),
        )
      } catch {
        // ignora se localStorage não estiver disponível
      }
    },

    restore(): void {
      try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (!raw) return
        const parsed = JSON.parse(raw) as { step: number; answers: OnboardingAnswers }
        this.step = parsed.step ?? 0
        this.answers = { ...defaultAnswers(), ...parsed.answers }
      } catch {
        this.step = 0
        this.answers = defaultAnswers()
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

    goToStep(index: number): void {
      this.step = Math.max(0, index)
      this.persist()
    },

    finish(): void {
      this.completed = true
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {
        // ignora
      }
    },

    reset(): void {
      this.step = 0
      this.answers = defaultAnswers()
      this.completed = false
      this.prefillEmail = ''
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {
        // ignora
      }
    },
  },
})
