import type { StudyGoal, TimeToAchieve, WeeklyHours } from '@/stores/onboarding'

// Compartilhado entre o wizard de onboarding e o dashboard, pra não duplicar
// os mesmos rótulos em dois lugares.
export interface GoalOption {
  id: StudyGoal
  label: string
  icon: string
  /** Frase curta sob o nome, no cadastro. */
  hint?: string
  /** Ainda sem catálogo: aparece desabilitado e marcado "Em breve" no cadastro. */
  comingSoon?: boolean
  /** Só para rotular objetivos antigos; não aparece nas listas de escolha. */
  hidden?: boolean
}

export const GOAL_OPTIONS: GoalOption[] = [
  { id: 'enem', label: 'ENEM', icon: 'bi-mortarboard' },
  {
    id: 'vestibular',
    label: 'Vestibular específico (FUVEST, UNESP...)',
    icon: 'bi-journal-bookmark',
    comingSoon: true,
  },
  { id: 'concurso', label: 'Concurso público', icon: 'bi-bank' },
  {
    id: 'faculdade-pos',
    label: 'Faculdade, pós, mestrado ou doutorado',
    icon: 'bi-building',
    comingSoon: true,
  },
  { id: 'tecnico', label: 'Curso técnico', icon: 'bi-tools', comingSoon: true },
  // Reforço escolar e aprender por conta própria são a mesma coisa (conteúdo do próprio aluno,
  // BR-PERSONAL-009): uma só opção, "Personalizado". `reforco` fica só para objetivos já salvos.
  { id: 'reforco', label: 'Personalizado', icon: 'bi-lightbulb', hidden: true },
  {
    id: 'livre',
    label: 'Personalizado',
    icon: 'bi-lightbulb',
    hint: 'Estude pelos seus próprios materiais',
  },
]

/** O que a pessoa pode escolher ao criar um objetivo. */
export const PICKABLE_GOALS = GOAL_OPTIONS.filter((goal) => !goal.hidden)

export const isComingSoonGoal = (id: string | null | undefined): boolean =>
  GOAL_OPTIONS.some((goal) => goal.id === id && goal.comingSoon)

export const WEEKLY_HOURS_OPTIONS: Array<{ id: WeeklyHours; label: string; hint: string }> = [
  { id: 'ate3', label: 'Até 3h', hint: 'por semana' },
  { id: '3a7', label: '3h a 7h', hint: 'por semana' },
  { id: '7a14', label: '7h a 14h', hint: 'por semana' },
  { id: 'mais14', label: 'Mais de 14h', hint: 'por semana' },
]

export const TIME_TO_ACHIEVE_OPTIONS: Array<{ id: TimeToAchieve; label: string }> = [
  { id: 'menos1mes', label: 'Menos de 1 mês' },
  { id: '1a3meses', label: '1 a 3 meses' },
  { id: '3a6meses', label: '3 a 6 meses' },
  { id: '6a12meses', label: '6 meses a 1 ano' },
  { id: 'mais1ano', label: 'Mais de 1 ano' },
]
