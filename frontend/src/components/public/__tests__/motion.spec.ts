import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { acquireSmoothScroll, addScene, invalidateScenes, progressOf } from '../motion/engine'
import ManifestoSection from '../ManifestoSection.vue'
import HowItWorks from '../HowItWorks.vue'
import ObjectiveMarquee from '../ObjectiveMarquee.vue'
import HeroScene from '../HeroScene.vue'
import { PUBLIC_OBJECTIVES } from '@/content/public/objectives'

// jsdom não tem IntersectionObserver/ResizeObserver nem quadros: sem estes stubs o motor
// desligaria sempre e os testes de fallback passariam por acaso.
class FakeObserver {
  observe() {}
  disconnect() {}
}

let frames: FrameRequestCallback[] = []
const flush = () => {
  const run = frames
  frames = []
  run.forEach((cb) => cb(performance.now()))
}

type Listener = () => void
let mediaListeners: Map<string, Listener[]>
let mediaState: (query: string) => boolean

const setMedia = (matches: (query: string) => boolean) => {
  mediaState = matches
}

beforeEach(() => {
  frames = []
  mediaListeners = new Map()
  vi.stubGlobal('IntersectionObserver', FakeObserver)
  vi.stubGlobal('ResizeObserver', FakeObserver)
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return mediaState(query)
    },
    media: query,
    addEventListener: (_: string, cb: Listener) =>
      mediaListeners.set(query, [...(mediaListeners.get(query) ?? []), cb]),
    removeEventListener() {},
  }))
})

afterEach(() => vi.unstubAllGlobals())

const desktop = (q: string) => !q.includes('reduce')
const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
})

describe('progressOf', () => {
  it('pinned vai de 0 (topo no topo) a 1 (fim no fim) e satura', () => {
    const box = { top: 1000, height: 3000 }
    expect(progressOf(box, 900, 1000, 'pinned')).toBe(0)
    expect(progressOf(box, 2000, 1000, 'pinned')).toBe(0.5)
    expect(progressOf(box, 9000, 1000, 'pinned')).toBe(1)
  })

  it('seção menor que a tela não divide por zero', () => {
    expect(progressOf({ top: 0, height: 500 }, 100, 1000, 'pinned')).toBe(0)
  })

  it('enter vai de 0 (topo entrando embaixo) a 1 (topo em endAt)', () => {
    const box = { top: 2000, height: 400 }
    expect(progressOf(box, 1000, 1000, 'enter', 0.3)).toBe(0)
    expect(progressOf(box, 1700, 1000, 'enter', 0.3)).toBe(1)
    expect(progressOf(box, 1350, 1000, 'enter', 0.3)).toBeCloseTo(0.5)
  })

  it('through vai de 0 (entrando) a 1 (saindo por cima)', () => {
    const box = { top: 2000, height: 1000 }
    expect(progressOf(box, 1000, 1000, 'through')).toBe(0)
    expect(progressOf(box, 3000, 1000, 'through')).toBe(1)
  })
})

describe('motor', () => {
  it('com a página parada não roda nenhuma cena; só roda de novo quando pedem', () => {
    const update = vi.fn<() => void>()
    const el = document.createElement('div')
    const remove = addScene({ el, update })
    flush() // primeiro quadro + medição
    flush() // roda de novo já com a posição medida
    const settled = update.mock.calls.length
    expect(settled).toBeGreaterThan(0)
    for (let i = 0; i < 10; i++) flush()
    expect(update).toHaveBeenCalledTimes(settled)
    invalidateScenes()
    flush()
    expect(update).toHaveBeenCalledTimes(settled + 1)
    remove()
  })

  it('cena que pede quadro de dentro do tick não abre uma segunda cadeia de rAF', () => {
    let asks = 5
    const el = document.createElement('div')
    const remove = addScene({
      el,
      update: () => {
        if (asks-- > 0) invalidateScenes()
      },
    })
    for (let i = 0; i < 8; i++) {
      flush()
      expect(frames.length).toBeLessThanOrEqual(1)
    }
    remove()
  })

  it('Lenis não liga com reduced-motion', () => {
    setMedia(() => true)
    const release = acquireSmoothScroll()
    expect((window as unknown as { lenis?: unknown }).lenis).toBeUndefined()
    release()
  })
})

describe('fallback estático', () => {
  it('o manifesto lê como frase inteira, com destaque e enfeites fora do leitor de tela', () => {
    setMedia(() => true)
    const wrapper = mount(ManifestoSection, {
      props: { text: 'Estudar com *rumo* hoje. O Apex *organiza* o caminho.' },
    })
    expect(wrapper.get('.mf-text').text()).toBe('Estudar com rumo hoje. O Apex organiza o caminho.')
    expect(wrapper.findAll('.mf-sentence')).toHaveLength(2)
    expect(wrapper.findAll('em').map((w) => w.text())).toEqual(['rumo', 'organiza'])
    expect(wrapper.get('.mf-ornament').attributes('aria-hidden')).toBe('true')
  })

  it('com reduced-motion os passos não ficam presos, mesmo no desktop', () => {
    setMedia(() => true)
    const wrapper = mount(HowItWorks)
    expect(wrapper.classes()).not.toContain('is-pinned')
  })

  it('no celular os passos continuam lista vertical, sem barra de progresso', () => {
    setMedia((q) => (q.includes('reduce') ? false : !q.includes('min-width')))
    const wrapper = mount(HowItWorks)
    expect(wrapper.classes()).not.toContain('is-pinned')
    expect(wrapper.findAll('li.panel')).toHaveLength(4)
    expect(wrapper.find('.hiw-progress').exists()).toBe(false)
  })
})

describe('modo animado', () => {
  it('no desktop os passos ficam presos e desligam ao virar celular', async () => {
    setMedia(desktop)
    const wrapper = mount(HowItWorks)
    await wrapper.vm.$nextTick()
    expect(wrapper.classes()).toContain('is-pinned')
    expect(wrapper.get('.hiw-count').text()).toBe('01 / 04')
    expect(wrapper.findAll('li.panel.is-active')).toHaveLength(1)

    setMedia((q) => !q.includes('reduce') && !q.includes('min-width'))
    mediaListeners.forEach((list) => list.forEach((cb) => cb()))
    await wrapper.vm.$nextTick()
    expect(wrapper.classes()).not.toContain('is-pinned')
  })
})

describe('hero e faixa', () => {
  it('o hero tem título, chamada para começar e prende só no desktop', async () => {
    setMedia(desktop)
    const wrapper = mount(HeroScene, { global: { plugins: [router] } })
    await wrapper.vm.$nextTick()
    expect(wrapper.get('h1').text()).toContain('Seu objetivo')
    expect(wrapper.get('a[href="/comecar"]').text()).toContain('Começar grátis')
    expect(wrapper.classes()).toContain('is-pinned')
  })

  it('a faixa usa o catálogo público e é só decorativa', () => {
    setMedia(desktop)
    const wrapper = mount(ObjectiveMarquee)
    expect(wrapper.attributes('aria-hidden')).toBe('true')
    for (const objective of PUBLIC_OBJECTIVES) expect(wrapper.text()).toContain(objective.title)
  })
})
