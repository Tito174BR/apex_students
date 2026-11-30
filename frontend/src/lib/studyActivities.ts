import type { StudyActivity } from '@/types/api'

export const STUDY_ACTIVITY_INFO: Record<
  StudyActivity,
  { label: string; icon: string; cta: string }
> = {
  LEARN: { label: 'Aprender um conceito novo', icon: 'bi-lightbulb', cta: 'Começar a aprender' },
  PRACTICE: {
    label: 'Praticar o que você já viu',
    icon: 'bi-pencil-square',
    cta: 'Praticar agora',
  },
  REVIEW: { label: 'Revisar antes de esquecer', icon: 'bi-arrow-repeat', cta: 'Revisar agora' },
  REMEDIATE: { label: 'Corrigir um erro recorrente', icon: 'bi-tools', cta: 'Corrigir agora' },
  PREREQUISITE_REVIEW: {
    label: 'Reforçar uma base importante',
    icon: 'bi-bricks',
    cta: 'Reforçar base',
  },
  ASSESS: { label: 'Fazer uma avaliação', icon: 'bi-clipboard-check', cta: 'Começar avaliação' },
  ADVANCE: { label: 'Avançar pro próximo tópico', icon: 'bi-rocket-takeoff', cta: 'Avançar' },
}
