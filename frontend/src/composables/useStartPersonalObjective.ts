import { api } from '@/lib/api'
import { PERSONAL_OBJECTIVE_FOCUS } from '@/lib/personalTopics'
import { useOnboardingStore } from '@/stores/onboarding'

/**
 * Abre o objetivo de conteúdo personalizado (BR-PERSONAL-009). Ele ocupa uma vaga do plano, então
 * o servidor valida o limite antes de criar; se já existe, só é ativado.
 */
export async function startPersonalObjective(): Promise<
  { ok: true } | { ok: false; message: string }
> {
  const onboarding = useOnboardingStore()
  if (!onboarding.objectives.some((o) => o.focusId === PERSONAL_OBJECTIVE_FOCUS)) {
    try {
      const result = await api.validateObjective(
        onboarding.objectives.map((o) => ({ goal: o.goal, focusId: o.focusId })),
        { goal: 'livre', focusId: PERSONAL_OBJECTIVE_FOCUS },
      )
      if (!result.ok) return { ok: false, message: result.message }
    } catch {
      return { ok: false, message: 'Não foi possível verificar o limite do seu plano agora.' }
    }
  }
  onboarding.ensurePersonalObjective()
  return { ok: true }
}
