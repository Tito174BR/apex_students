import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import AppTour from '../AppTour.vue'
import { TOUR_STEPS } from '@/lib/appTour'
import { useUiStore } from '@/stores/ui'

// Node 25+ tem localStorage global vazio sem --localstorage-file; o teste usa memória.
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

// Uma página com todos os alvos dos passos (o layout real tem os mesmos data-tour).
const targets = [
  ...new Set(TOUR_STEPS.map((step) => step.target.match(/data-tour="([^"]+)"/)?.[1])),
].filter(Boolean)
const Page = {
  template: `<div>${targets.map((id) => `<div data-tour="${id}" />`).join('')}<aside data-app-sidebar /></div>`,
}

async function mountTour() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['/dashboard', '/feed'].map((path) => ({ path, component: Page })),
  })
  await router.push('/feed')
  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(
    { components: { AppTour, Page }, template: '<Page /><AppTour />' },
    { global: { plugins: [pinia, router] }, attachTo: document.body },
  )
  return { wrapper, router, ui: useUiStore() }
}

const click = (testid: string) =>
  (document.querySelector(`[data-testid=${testid}]`) as HTMLElement).click()
const title = () => document.querySelector('#app-tour-title')?.textContent?.trim()

describe('AppTour', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage())
    document.body.innerHTML = ''
  })

  it('mostra o aviso primeiro; "Agora não" fecha sem rodar o tour', async () => {
    const { wrapper, ui } = await mountTour()
    ui.startTour()
    await flushPromises()
    expect(document.querySelector('[data-testid=tour-intro]')).not.toBeNull()
    expect(document.querySelector('[data-testid=tour-next]')).toBeNull()
    click('tour-later')
    await flushPromises()
    expect(ui.tourOpen).toBe(false)
    wrapper.unmount()
  })

  it('Iniciar percorre todos os passos, abre/fecha o menu e volta à página de origem', async () => {
    const { wrapper, router, ui } = await mountTour()
    ui.startTour()
    await flushPromises()
    click('tour-start')
    const seen: string[] = []
    for (const step of TOUR_STEPS) {
      await vi.waitFor(() => expect(title()).toBe(step.title), { timeout: 3000 })
      seen.push(title()!)
      expect(ui.tourDrawer).toBe(!!step.drawer)
      click('tour-next')
    }
    await vi.waitFor(() => expect(ui.tourOpen).toBe(false))
    expect(seen).toHaveLength(TOUR_STEPS.length)
    expect(ui.tourDrawer).toBe(false)
    expect(router.currentRoute.value.path).toBe('/feed')
    wrapper.unmount()
  })

  it('cobre cada aba do painel e cada item do menu lateral', () => {
    const ids = TOUR_STEPS.map((step) => step.id)
    for (const tab of [
      'dashboard',
      'progresso',
      'trilha',
      'praticar',
      'agent',
      'flashcards',
      'feed',
    ])
      expect(ids).toContain(`tab-${tab}`)
    for (const item of [
      'objectives',
      'newpost',
      'amigos',
      'grupos',
      'comunidades',
      'mensagens',
      'salvos',
      'feedback',
      'account',
    ])
      expect(ids).toContain(`drawer-${item}`)
  })
})
