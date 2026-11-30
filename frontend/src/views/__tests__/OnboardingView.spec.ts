import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { LocationQuery } from 'vue-router'
import { useOnboardingStore } from '@/stores/onboarding'

const route = vi.hoisted(() => ({ query: {} as LocationQuery }))

vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => route,
  useRouter: () => ({ push: vi.fn<() => void>(), replace: vi.fn<() => void>() }),
}))
vi.mock('@/lib/api', () => ({ api: {} }))

import OnboardingView from '../OnboardingView.vue'

async function mountView(query: LocationQuery) {
  route.query = query
  mount(OnboardingView, {
    global: {
      stubs: {
        RouterLink: RouterLinkStub,
        SearchableSelect: true,
        SubjectTopicsPicker: true,
        HCaptchaWidget: true,
      },
    },
  })
  await flushPromises()
  return useOnboardingStore()
}

describe('OnboardingView: escolhas vindas da home', () => {
  beforeEach(() => {
    // O cadastro em andamento volta do localStorage; o Node do teste não tem um funcional.
    const data = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    })
    setActivePinia(createPinia())
  })

  it('pré-seleciona objetivo, horas e prazo do link', async () => {
    const onboarding = await mountView({ objetivo: 'enem', horas: '3a7', prazo: '1a3meses' })
    expect(onboarding.answers.goals).toEqual(['enem'])
    expect(onboarding.answers.primaryGoal).toBe('enem')
    expect(onboarding.answers.weeklyHours).toBe('3a7')
    expect(onboarding.answers.timeToAchieve).toBe('1a3meses')
  })

  it('ignora valores fora das opções', async () => {
    const onboarding = await mountView({ objetivo: 'medicina', horas: '99' })
    expect(onboarding.answers.goals).toEqual([])
    expect(onboarding.answers.weeklyHours).toBeFalsy()
  })

  it('não sobrescreve um cadastro já em andamento', async () => {
    const started = useOnboardingStore()
    started.toggleGoal('concurso')
    started.setField('primaryGoal', 'concurso')
    const onboarding = await mountView({ objetivo: 'enem' })
    expect(onboarding.answers.goals).toEqual(['concurso'])
    expect(onboarding.answers.primaryGoal).toBe('concurso')
  })
})
