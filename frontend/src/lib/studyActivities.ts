import type { SessionStatus, StudyActivity } from '@/types/api'

// Rótulos de tela das atividades da política pedagógica (mesmos textos do app-estudantes).
export const STUDY_ACTIVITY_INFO: Record<StudyActivity, { label: string; icon: string }> = {
  LEARN: { label: 'Aprender um conceito novo', icon: 'bi-lightbulb' },
  PRACTICE: { label: 'Praticar o que você já viu', icon: 'bi-pencil-square' },
  REVIEW: { label: 'Revisar antes de esquecer', icon: 'bi-arrow-repeat' },
  REMEDIATE: { label: 'Corrigir um erro recorrente', icon: 'bi-tools' },
  PREREQUISITE_REVIEW: { label: 'Reforçar uma base importante', icon: 'bi-bricks' },
  ASSESS: { label: 'Fazer uma avaliação', icon: 'bi-clipboard-check' },
  ADVANCE: { label: 'Avançar pro próximo tópico', icon: 'bi-rocket-takeoff' },
}

export function activityInfo(type: string): { label: string; icon: string } {
  return STUDY_ACTIVITY_INFO[type as StudyActivity] ?? { label: type, icon: 'bi-journal' }
}

export const SESSION_STATUS_LABEL: Record<SessionStatus, string> = {
  ACTIVE: 'Em andamento',
  PAUSED: 'Pausada',
  COMPLETED: 'Concluída',
  ABANDONED: 'Abandonada',
  ARCHIVED: 'Arquivada',
}
