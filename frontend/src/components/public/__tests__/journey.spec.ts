import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import StartJourney from '../StartJourney.vue'
import ObjectivesRail from '../ObjectivesRail.vue'
import { useOnboardingStore } from '@/stores/onboarding'
import { firstPendingStep } from '@/lib/startQuery'
import { popularObjectives } from '@/content/public/objectives'

function memoryStorage(): Storage {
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

const makeRouter = () =>
  createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
  })

beforeEach(() => {
  setActivePinia(createPinia())
  vi.stubGlobal('localStorage', memoryStorage())
  // Sem motor (jsdom): reduced-motion faz a escolha avançar sem esperar animação.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduce'),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const clickText = async (wrapper: ReturnType<typeof mount>, text: string) => {
  const button = wrapper.findAll('button').find((b) => b.text().includes(text))
  expect(button, `botão "${text}"`).toBeDefined()
  await button!.trigger('click')
  vi.runAllTimers()
  await flushPromises()
}

describe('firstPendingStep', () => {
  const steps = ['name', 'goals', 'target-goal', 'weekly-hours', 'account'] as const
  it('para na primeira etapa sem resposta', () => {
    expect(firstPendingStep(steps, new Set(['name', 'goals', 'weekly-hours']))).toBe(2)
  })
  it('tudo respondido vai para a última (conta)', () => {
    expect(firstPendingStep(steps, new Set(steps))).toBe(4)
  })
})

describe('StartJourney', () => {
  it('quatro perguntas montam o plano e levam ao cadastro com tudo no store', async () => {
    const router = makeRouter()
    const push = vi.spyOn(router, 'push')
    const wrapper = mount(StartJourney, { global: { plugins: [router] } })

    await clickText(wrapper, 'Vamos lá')
    await wrapper.get('#journey-name').setValue('Ana Souza')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('h2').text()).toContain('Ana, para o que você está')

    await clickText(wrapper, 'Concurso público')
    await clickText(wrapper, '3h a 7h')
    await clickText(wrapper, '3 a 6 meses')
    expect(wrapper.get('h2').text()).toContain('Pronto, Ana')
    expect(wrapper.get('.plan').text()).toContain('Concurso público')
    expect(wrapper.get('.plan').text()).toContain('4/4')

    await clickText(wrapper, 'Continuar meu cadastro')
    const onboarding = useOnboardingStore()
    expect(onboarding.answers.name).toBe('Ana Souza')
    expect(onboarding.answers.goals).toEqual(['concurso'])
    expect(onboarding.answers.primaryGoal).toBe('concurso')
    expect(onboarding.answers.weeklyHours).toBe('3a7')
    expect(onboarding.answers.timeToAchieve).toBe('3a6meses')
    // O nome vai pelo store, nunca pela URL.
    expect(push).toHaveBeenCalledWith({ path: '/comecar', query: { continuar: '1' } })
  })

  it('sem nome não avança; voltar retorna à pergunta anterior', async () => {
    const wrapper = mount(StartJourney, { global: { plugins: [makeRouter()] } })
    await clickText(wrapper, 'Vamos lá')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    await clickText(wrapper, 'Voltar')
    expect(wrapper.get('h2').text()).toContain('Monte o seu começo')
  })
})

describe('StartJourney e objetivos "em breve"', () => {
  it('objetivos sem catálogo aparecem desabilitados e não podem ser escolhidos', async () => {
    const wrapper = mount(StartJourney, { global: { plugins: [makeRouter()] } })
    await clickText(wrapper, 'Vamos lá')
    await wrapper.get('#journey-name').setValue('Ana')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    const soon = wrapper.findAll('.q-option').filter((b) => b.text().includes('Em breve'))
    expect(soon.length).toBeGreaterThan(0)
    for (const option of soon) expect(option.attributes('disabled')).toBeDefined()
    // Reforço e "por conta própria" são uma opção só: Personalizado.
    expect(
      wrapper.findAll('.q-option').filter((b) => b.text().includes('Personalizado')),
    ).toHaveLength(1)
    expect(wrapper.text()).not.toContain('Reforço escolar')
  })
})

describe('ObjectivesRail', () => {
  it('mostra os objetivos populares com link de começo e o cartão de ver todos', () => {
    const wrapper = mount(ObjectivesRail, { global: { plugins: [makeRouter()] } })
    const tiles = wrapper.findAll('a.tile')
    expect(tiles).toHaveLength(popularObjectives().length + 1)
    expect(tiles[0]!.attributes('href')).toContain('/comecar?objetivo=')
    expect(tiles[tiles.length - 1]!.attributes('href')).toBe('/objetivos')
    // Objetivo ainda sem catálogo não promete "começar com este".
    const soonTiles = tiles.filter((t) => t.text().includes('Em breve'))
    for (const tile of soonTiles) expect(tile.text()).toContain('Criar conta')
    // Sem desktop com mouse: carrossel nativo, com dica de deslizar.
    expect(wrapper.classes()).not.toContain('is-pinned')
  })
})
