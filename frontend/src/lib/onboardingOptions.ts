import type { StudyGoal, TimeToAchieve, WeeklyHours } from '@/stores/onboarding'

// Compartilhado entre o onboarding e o planejador da home, pra não duplicar os rótulos.
export const GOAL_OPTIONS: Array<{ id: StudyGoal; label: string; icon: string }> = [
  { id: 'enem', label: 'ENEM', icon: 'bi-mortarboard' },
  {
    id: 'vestibular',
    label: 'Vestibular específico (FUVEST, UNESP...)',
    icon: 'bi-journal-bookmark',
  },
  { id: 'concurso', label: 'Concurso público', icon: 'bi-bank' },
  { id: 'faculdade-pos', label: 'Faculdade, pós, mestrado ou doutorado', icon: 'bi-building' },
  { id: 'tecnico', label: 'Curso técnico', icon: 'bi-tools' },
  { id: 'reforco', label: 'Reforço escolar', icon: 'bi-journal-text' },
  { id: 'livre', label: 'Aprender por conta própria', icon: 'bi-lightbulb' },
]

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
