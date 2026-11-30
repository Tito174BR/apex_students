import type { LocationQuery } from 'vue-router'
import type { StudyGoal, TimeToAchieve, WeeklyHours } from '@/stores/onboarding'
import {
  GOAL_OPTIONS,
  TIME_TO_ACHIEVE_OPTIONS,
  WEEKLY_HOURS_OPTIONS,
} from '@/lib/onboardingOptions'

export interface StartPrefill {
  goal?: StudyGoal
  weeklyHours?: WeeklyHours
  timeToAchieve?: TimeToAchieve
}

function pick<T extends string>(value: unknown, valid: readonly T[]): T | undefined {
  return typeof value === 'string' && (valid as readonly string[]).includes(value)
    ? (value as T)
    : undefined
}

/** Lê ?objetivo=&horas=&prazo= do link das páginas públicas; valor fora das opções é ignorado. */
export function parseStartQuery(query: LocationQuery): StartPrefill {
  const goal = pick(
    query.objetivo,
    GOAL_OPTIONS.map((o) => o.id),
  )
  const weeklyHours = pick(
    query.horas,
    WEEKLY_HOURS_OPTIONS.map((o) => o.id),
  )
  const timeToAchieve = pick(
    query.prazo,
    TIME_TO_ACHIEVE_OPTIONS.map((o) => o.id),
  )
  return {
    ...(goal ? { goal } : {}),
    ...(weeklyHours ? { weeklyHours } : {}),
    ...(timeToAchieve ? { timeToAchieve } : {}),
  }
}

/** Link do cadastro com as escolhas da home (cada parte é opcional). */
export function startUrl(prefill: StartPrefill): string {
  const params = new URLSearchParams()
  if (prefill.goal) params.set('objetivo', prefill.goal)
  if (prefill.weeklyHours) params.set('horas', prefill.weeklyHours)
  if (prefill.timeToAchieve) params.set('prazo', prefill.timeToAchieve)
  const text = params.toString()
  return text ? `/comecar?${text}` : '/comecar'
}
