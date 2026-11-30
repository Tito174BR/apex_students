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
    { get: (t, k) => (t as never)[k] ?? vi.fn<() => Promise<unknown>>(async () => ({})) },
  ),
}))
vi.mock('@/composables/useConfirm', () => ({ confirmAction: mocks.confirm }))

import HomeSidebar from '../HomeSidebar.vue'
import { useLearningStore } from '@/stores/learning'

function mountSidebar() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<i />' } }],
  })
  return mount(HomeSidebar, { global: { plugins: [router] } })
}

describe('HomeSidebar — assuntos mais acessados', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })
    vi.clearAllMocks()
    const learning = useLearningStore()
    learning.topics['tecnico:docker'] = {
      id: 'tecnico:docker',
      topic: 'Docker',
      discipline: 'Técnico',
      disciplineId: 'tecnico',
      opens: 3,
      lastOpenedAt: '2026-11-02T00:00:00Z',
    } as never
    learning.topics['personal:abc'] = {
      id: 'personal:abc',
      topic: 'Conteúdo antigo',
      discipline: 'Assunto pessoal',
      disciplineId: 'personal',
      opens: 1,
      lastOpenedAt: '2026-11-03T00:00:00Z',
    } as never
  })

  it('o assunto do catálogo sai da lista dos acessados (zera as aberturas) e continua no plano', async () => {
    const wrapper = mountSidebar()
    const button = wrapper
      .findAll('[data-testid=sidebar-recent-remove]')
      .find((b) => b.attributes('aria-label')?.includes('Docker'))!
    await button.trigger('click')
    await flushPromises()
    const learning = useLearningStore()
    expect(learning.topics['tecnico:docker']?.opens).toBe(0)
    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('Docker')
  })

  it('conteúdo pessoal pede confirmação e é apagado no servidor e da lista', async () => {
    mocks.confirm.mockResolvedValue(true)
    mocks.deletePersonalTopic.mockResolvedValue(undefined)
    const wrapper = mountSidebar()
    await wrapper
      .findAll('[data-testid=sidebar-recent-remove]')
      .find((b) => b.attributes('aria-label')?.includes('Conteúdo antigo'))!
      .trigger('click')
    await flushPromises()
    expect(mocks.deletePersonalTopic).toHaveBeenCalledWith('abc')
    expect(useLearningStore().topics['personal:abc']).toBeUndefined()
    expect(wrapper.text()).not.toContain('Conteúdo antigo')
  })

  it('sem nenhum acessado (lista do plano) não há botão de remover', async () => {
    const learning = useLearningStore()
    for (const topic of Object.values(learning.topics)) (topic as { opens?: number }).opens = 0
    const wrapper = mountSidebar()
    expect(wrapper.find('[data-testid=sidebar-recent-remove]').exists()).toBe(false)
  })
})
