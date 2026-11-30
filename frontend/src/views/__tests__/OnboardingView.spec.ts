import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/stores/auth'
import { useOnboardingStore } from '@/stores/onboarding'
import OnboardingView from '../OnboardingView.vue'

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

async function mountView(url = '/') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: {} }],
  })
  await router.push(url)
  await router.isReady()
  const wrapper = mount(OnboardingView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe('OnboardingView (cadastro, sem sessão)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.stubGlobal('localStorage', createMemoryStorage())
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 401 })),
    )
    vi.spyOn(useAuthStore(), 'ensureSession').mockResolvedValue(false)
  })

  it('passo salvo além da lista volta ao último passo em vez de contar passos sem fim', async () => {
    const onboarding = useOnboardingStore()
    onboarding.restore = () => onboarding.goToStep(40)
    const wrapper = await mountView()
    expect(onboarding.step).toBeLessThan(10)
    expect(wrapper.text()).not.toContain('Passo 41')
  })

  it('pular as etapas de objetivo vai direto pra conta, mantém o nome e descarta o resto', async () => {
    const onboarding = useOnboardingStore()
    onboarding.setField('name', 'Ana')
    onboarding.toggleGoal('concurso')
    onboarding.goToStep(1)
    const wrapper = await mountView()
    const skip = wrapper.findAll('button').find((b) => b.text().startsWith('Pular por agora'))
    expect(skip).toBeDefined()
    await skip!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Crie sua conta')
    expect(onboarding.answers.name).toBe('Ana')
    expect(onboarding.answers.goals).toEqual([])
    expect(wrapper.findAll('button').some((b) => b.text().startsWith('Pular por agora'))).toBe(
      false,
    )
  })

  it('vindo do "Seu começo" da home, abre na primeira etapa que falta (aqui, a conta)', async () => {
    const onboarding = useOnboardingStore()
    onboarding.setField('name', 'Ana')
    onboarding.toggleGoal('livre')
    onboarding.setField('primaryGoal', 'livre')
    onboarding.setField('weeklyHours', '3a7')
    onboarding.setField('timeToAchieve', '3a6meses')
    const wrapper = await mountView('/?continuar=1')
    expect(wrapper.text()).toContain('Crie sua conta')
    expect(onboarding.answers.name).toBe('Ana')
  })

  it('vindo da home com concurso, para na escolha da prova antes de horas e prazo', async () => {
    const onboarding = useOnboardingStore()
    onboarding.setField('name', 'Ana')
    onboarding.toggleGoal('concurso')
    onboarding.setField('primaryGoal', 'concurso')
    onboarding.setField('weeklyHours', '3a7')
    onboarding.setField('timeToAchieve', '3a6meses')
    await mountView('/?continuar=1')
    expect(onboarding.step).toBe(2)
  })

  it('sem ?continuar=1 o cadastro começa do nome, mesmo com respostas no store', async () => {
    const onboarding = useOnboardingStore()
    onboarding.setField('name', 'Ana')
    onboarding.toggleGoal('livre')
    await mountView('/')
    expect(onboarding.step).toBe(0)
  })

  it('vestibular, faculdade/pós e técnico ficam desabilitados "Em breve"; Personalizado é uma só opção', async () => {
    const onboarding = useOnboardingStore()
    onboarding.setField('name', 'Ana')
    onboarding.goToStep(1)
    const wrapper = await mountView()
    for (const id of ['vestibular', 'faculdade-pos', 'tecnico']) {
      const card = wrapper.get(`[data-testid=goal-${id}]`)
      expect(card.attributes('disabled')).toBeDefined()
      expect(card.text()).toContain('Em breve')
      await card.trigger('click')
    }
    expect(onboarding.answers.goals).toEqual([])
    // Reforço escolar e aprender por conta própria viraram uma opção só.
    expect(wrapper.find('[data-testid=goal-reforco]').exists()).toBe(false)
    expect(wrapper.get('[data-testid=goal-livre]').text()).toContain('Personalizado')
    expect(wrapper.text()).not.toContain('Aprender por conta própria')
    expect(wrapper.text()).not.toContain('Reforço escolar')
    await wrapper.get('[data-testid=goal-enem]').trigger('click')
    expect(onboarding.answers.goals).toEqual(['enem'])
  })

  it('rascunho antigo com objetivo "em breve" ou reforço é limpo ao abrir', async () => {
    const onboarding = useOnboardingStore()
    onboarding.setField('name', 'Ana')
    onboarding.setField('goals', ['tecnico', 'reforco', 'enem'])
    onboarding.setField('primaryGoal', 'tecnico')
    onboarding.goToStep(1)
    await mountView()
    expect(onboarding.answers.goals).toEqual(['livre', 'enem'])
    expect(onboarding.answers.primaryGoal).toBeNull()
  })

  it('o passo do nome não pode ser pulado', async () => {
    const wrapper = await mountView()
    expect(wrapper.findAll('button').some((b) => b.text().startsWith('Pular por agora'))).toBe(
      false,
    )
  })
})
