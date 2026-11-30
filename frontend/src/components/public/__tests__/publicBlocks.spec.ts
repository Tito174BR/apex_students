import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import ObjectiveExplorer from '../ObjectiveExplorer.vue'
import StartPlanner from '../StartPlanner.vue'
import TestimonialsSection from '../TestimonialsSection.vue'
import { PUBLIC_OBJECTIVES, popularObjectives } from '@/content/public/objectives'

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
})
const mountWith = (component: object, props: object = {}) =>
  mount(component, { props, global: { plugins: [router] } })

beforeEach(() => setActivePinia(createPinia()))

describe('ObjectiveExplorer', () => {
  it('na página completa começa em Todos e as abas filtram', async () => {
    const wrapper = mountWith(ObjectiveExplorer, { searchable: true })
    expect(wrapper.findAll('.objective-card')).toHaveLength(PUBLIC_OBJECTIVES.length)
    const cursos = wrapper.findAll('button').find((b) => b.text().includes('Cursos'))!
    await cursos.trigger('click')
    expect(wrapper.findAll('.objective-card').length).toBeLessThan(PUBLIC_OBJECTIVES.length)
  })

  it('a busca filtra e mostra o estado vazio com saída', async () => {
    const wrapper = mountWith(ObjectiveExplorer, { searchable: true })
    await wrapper.get('input[type="search"]').setValue('enfermagem')
    expect(wrapper.findAll('.objective-card').map((c) => c.text())).toEqual([
      expect.stringContaining('Enfermagem'),
    ])
    await wrapper.get('input[type="search"]').setValue('zzzz')
    expect(wrapper.find('[role="status"]').text()).toContain('Nenhum objetivo')
  })

  it('na home só mostra os mais procurados da primeira categoria', () => {
    const wrapper = mountWith(ObjectiveExplorer, { popularOnly: true })
    const expected = popularObjectives().filter((o) => o.category === 'concursos')
    expect(wrapper.findAll('.objective-card')).toHaveLength(expected.length)
  })
})

describe('StartPlanner', () => {
  it('sem escolha leva ao cadastro puro; com escolhas monta a query', async () => {
    const wrapper = mountWith(StartPlanner)
    const cta = () => wrapper.get('[data-testid="planner-cta"]').attributes('href')
    expect(cta()).toBe('/comecar')
    await wrapper
      .findAll('button')
      .find((b) => b.text().includes('ENEM'))!
      .trigger('click')
    await wrapper
      .findAll('button')
      .find((b) => b.text() === '3h a 7h')!
      .trigger('click')
    expect(cta()).toBe('/comecar?objetivo=enem&horas=3a7')
    expect(wrapper.get('[data-testid="planner-summary"]').text()).toBe('ENEM · 3h a 7h por semana')
  })
})

describe('TestimonialsSection', () => {
  it('sem depoimentos reais mostra o convite, nunca texto inventado', () => {
    const wrapper = mountWith(TestimonialsSection)
    expect(wrapper.find('[data-testid="testimonials-invite"]').exists()).toBe(true)
    expect(wrapper.find('blockquote').exists()).toBe(false)
  })
})
