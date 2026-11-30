import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

type ApiFn = (...args: unknown[]) => Promise<unknown>

const api = vi.hoisted(() => ({
  getStudyPlan: vi.fn<ApiFn>(),
  saveStudyPlan: vi.fn<ApiFn>(),
}))
vi.mock('@/lib/api', () => ({ api }))

import { useOnboardingStore } from '../onboarding'
import { useLearningStore } from '../learning'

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

const serverPlan = {
  answers: { name: 'Ana', goals: ['tecnico'], primaryGoal: 'tecnico', weeklyHours: '7a14' },
  objectives: [
    {
      id: 'obj-tecnico',
      goal: 'tecnico',
      focusId: 'tec-seguranca',
      focusLabel: 'Técnico em Segurança do Trabalho',
      subjects: [],
      subjectTopics: {},
      configured: true,
      palette: 'sky',
      createdAt: '2026-10-16T12:00:00.000Z',
    },
  ],
  excludedDisciplines: {},
  activeObjectiveId: null,
}

function answerOnboarding(): ReturnType<typeof useOnboardingStore> {
  const onboarding = useOnboardingStore()
  onboarding.setField('name', 'Bia')
  onboarding.toggleGoal('enem')
  onboarding.setField('primaryGoal', 'enem')
  return onboarding
}

describe('plano de estudo sincronizado com a conta', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.stubGlobal('localStorage', createMemoryStorage())
    api.getStudyPlan.mockReset()
    api.saveStudyPlan.mockReset().mockResolvedValue({ plan: {}, updatedAt: '' })
  })

  it('finish() com a conta envia o plano ao backend', async () => {
    const onboarding = answerOnboarding()
    expect(await onboarding.finish('user-1')).toBe(true)
    expect(api.saveStudyPlan).toHaveBeenCalledTimes(1)
    const sent = api.saveStudyPlan.mock.calls[0]![0] as { objectives: { goal: string }[] }
    expect(sent.objectives[0]!.goal).toBe('enem')
    expect(onboarding.ownerId).toBe('user-1')
  })

  it('sem conta, finish() não chama o backend', async () => {
    const onboarding = answerOnboarding()
    expect(await onboarding.finish()).toBe(false)
    expect(api.saveStudyPlan).not.toHaveBeenCalled()
  })

  it('plano do servidor substitui a cópia local e libera o painel', async () => {
    api.getStudyPlan.mockResolvedValue({ plan: { plan: serverPlan, updatedAt: '' } })
    const onboarding = useOnboardingStore()
    expect(onboarding.planReady).toBe(false)
    expect(await onboarding.syncWithAccount('user-1')).toBe(true)
    expect(onboarding.planReady).toBe(true)
    expect(onboarding.currentObjective?.focusLabel).toBe('Técnico em Segurança do Trabalho')
    expect(onboarding.answers.weeklyHours).toBe('7a14')
    expect(onboarding.completed).toBe(true)
  })

  it('conta sem plano no servidor adota o plano local sem dono e envia', async () => {
    api.getStudyPlan.mockResolvedValue({ plan: null })
    const onboarding = answerOnboarding()
    onboarding.completed = true
    onboarding.objectives = [{ ...serverPlan.objectives[0]!, goal: 'enem' } as never]
    expect(await onboarding.syncWithAccount('user-1')).toBe(true)
    expect(api.saveStudyPlan).toHaveBeenCalledTimes(1)
    expect(onboarding.ownerId).toBe('user-1')
  })

  it('plano e estudos em memória de outra conta são descartados', async () => {
    api.getStudyPlan.mockResolvedValue({ plan: null })
    const onboarding = answerOnboarding()
    await onboarding.finish('user-1')
    useLearningStore().history = [{ topicId: 'x' } as never]

    expect(await onboarding.syncWithAccount('user-2')).toBe(false)
    expect(onboarding.objectives).toEqual([])
    expect(onboarding.ownerId).toBe('user-2')
    expect(useLearningStore().history).toEqual([])
  })

  it('sem resposta do backend o plano fica em erro (sem usar a cópia local)', async () => {
    api.getStudyPlan.mockRejectedValue(new Error('offline'))
    const onboarding = answerOnboarding()
    await onboarding.finish('user-1')
    expect(await onboarding.syncWithAccount('user-1')).toBe(false)
    expect(onboarding.planError).toBe(true)
  })

  it('rascunho do onboarding em andamento é mantido ao entrar', async () => {
    api.getStudyPlan.mockResolvedValue({ plan: null })
    const onboarding = answerOnboarding()
    await onboarding.syncWithAccount('user-1')
    expect(onboarding.answers.name).toBe('Bia')
    expect(onboarding.completed).toBe(false)
  })
})
