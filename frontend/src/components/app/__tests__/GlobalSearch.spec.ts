import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'

const mocks = vi.hoisted(() => ({
  deletePersonalTopic: vi.fn<(id: string) => Promise<void>>(),
  confirm: vi.fn<() => Promise<boolean>>(),
}))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: new Proxy(
    { deletePersonalTopic: mocks.deletePersonalTopic },
    {
      get: (t, k) => (t as never)[k] ?? vi.fn<() => Promise<unknown>>(async () => ({ items: [] })),
    },
  ),
}))
vi.mock('@/composables/useConfirm', () => ({ confirmAction: mocks.confirm }))
vi.mock('@/lib/onboardingCatalog', () => ({
  onboardingCatalog: {
    load: vi.fn<() => Promise<unknown>>(async () => ({ courses: [] })),
    courses: vi.fn<() => Promise<unknown[]>>(async () => []),
  },
}))

import GlobalSearch from '../GlobalSearch.vue'
import { useLearningStore } from '@/stores/learning'

function stubStorage() {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  })
}

async function openSearch() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<i />' } }],
  })
  const wrapper = mount(GlobalSearch, { global: { plugins: [router] }, attachTo: document.body })
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
  await flushPromises()
  return wrapper
}

describe('GlobalSearch — acessados recentemente', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    stubStorage()
    vi.clearAllMocks()
    const learning = useLearningStore()
    learning.topics['tecnico:docker'] = {
      id: 'tecnico:docker',
      topic: 'Docker',
      discipline: 'Técnico',
      disciplineId: 'tecnico',
      lastOpenedAt: '2026-11-02T00:00:00Z',
    } as never
    learning.topics['personal:abc'] = {
      id: 'personal:abc',
      topic: 'Conteúdo antigo',
      discipline: 'Assunto pessoal',
      disciplineId: 'personal',
      lastOpenedAt: '2026-11-03T00:00:00Z',
    } as never
  })

  it('cada recente tem um botão para remover; o do catálogo só sai da lista', async () => {
    const wrapper = await openSearch()
    const removers = document.body.querySelectorAll('[data-testid=recent-remove]')
    expect(removers).toHaveLength(2)
    const docker = [...removers].find((b) => b.getAttribute('aria-label')?.includes('Docker'))!
    ;(docker as HTMLButtonElement).click()
    await flushPromises()
    const learning = useLearningStore()
    expect(learning.topics['tecnico:docker']).toBeDefined()
    expect(learning.topics['tecnico:docker']!.lastOpenedAt).toBeUndefined()
    expect(mocks.confirm).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('conteúdo pessoal pede confirmação e é apagado no servidor e daqui', async () => {
    mocks.confirm.mockResolvedValue(true)
    mocks.deletePersonalTopic.mockResolvedValue(undefined)
    const wrapper = await openSearch()
    const button = [...document.body.querySelectorAll('[data-testid=recent-remove]')].find((b) =>
      b.getAttribute('aria-label')?.includes('Conteúdo antigo'),
    ) as HTMLButtonElement
    button.click()
    await flushPromises()
    expect(mocks.deletePersonalTopic).toHaveBeenCalledWith('abc')
    expect(useLearningStore().topics['personal:abc']).toBeUndefined()
    wrapper.unmount()
  })

  it('se a pessoa desiste na confirmação, nada é apagado', async () => {
    mocks.confirm.mockResolvedValue(false)
    const wrapper = await openSearch()
    ;(
      [...document.body.querySelectorAll('[data-testid=recent-remove]')].find((b) =>
        b.getAttribute('aria-label')?.includes('Conteúdo antigo'),
      ) as HTMLButtonElement
    ).click()
    await flushPromises()
    expect(mocks.deletePersonalTopic).not.toHaveBeenCalled()
    expect(useLearningStore().topics['personal:abc']).toBeDefined()
    wrapper.unmount()
  })
})
