import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const loadScriptOnce = vi.hoisted(() => vi.fn<(src: string) => Promise<void>>())
vi.mock('@/composables/useScriptLoader', () => ({ loadScriptOnce }))
// O arrasto tem teste próprio; aqui o timer dele vazaria depois do teste.
vi.mock('@/lib/vlibrasDock', () => ({ whenButtonReady: vi.fn<() => void>() }))

import VLibrasWidget from '../VLibrasWidget.vue'
import { useConsentStore } from '@/stores/consent'

const widget = vi.fn<(appUrl: string) => void>()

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

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  loadScriptOnce.mockResolvedValue(undefined)
  window.VLibras = { Widget: widget as unknown as new (appUrl: string) => unknown }
  vi.stubGlobal('localStorage', createMemoryStorage())
})
afterEach(() => {
  delete window.VLibras
})

describe('VLibrasWidget', () => {
  it('desenha o marcador que o plugin oficial procura', () => {
    const wrapper = mount(VLibrasWidget)
    expect(wrapper.find('[vw]').classes()).toContain('enabled')
    expect(wrapper.find('[vw-access-button]').exists()).toBe(true)
    expect(wrapper.find('[vw-plugin-wrapper] .vw-plugin-top-wrapper').exists()).toBe(true)
  })

  it('é essencial: carrega o script oficial e inicia o widget uma vez, mesmo só com cookies essenciais', async () => {
    useConsentStore().decide('essential')
    mount(VLibrasWidget)
    await flushPromises()
    expect(loadScriptOnce).toHaveBeenCalledWith('https://vlibras.gov.br/app/vlibras-plugin.js')
    expect(widget).toHaveBeenCalledTimes(1)
    expect(widget).toHaveBeenCalledWith('https://vlibras.gov.br/app')
  })

  it('carrega também antes de a pessoa decidir sobre os cookies', async () => {
    mount(VLibrasWidget)
    await flushPromises()
    expect(widget).toHaveBeenCalledTimes(1)
  })

  it('serviço fora do ar não quebra o app', async () => {
    loadScriptOnce.mockRejectedValue(new Error('offline'))
    expect(() => mount(VLibrasWidget)).not.toThrow()
    await flushPromises()
    expect(widget).not.toHaveBeenCalled()
  })
})
