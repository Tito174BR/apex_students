import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

const needRefresh = ref(false)
const offlineReady = ref(false)
const updateServiceWorker = vi.fn<(reload?: boolean) => Promise<void>>()

vi.mock('virtual:pwa-register/vue', () => ({
  useRegisterSW: () => ({ needRefresh, offlineReady, updateServiceWorker }),
}))

const { default: PwaStatus } = await import('../PwaStatus.vue')

function setOnline(online: boolean): void {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online)
  window.dispatchEvent(new Event(online ? 'online' : 'offline'))
}

describe('PwaStatus', () => {
  beforeEach(() => {
    needRefresh.value = false
    offlineReady.value = false
    updateServiceWorker.mockReset()
  })

  afterEach(() => vi.restoreAllMocks())

  it('avisa quando a conexão cai e some quando volta', async () => {
    const wrapper = mount(PwaStatus)
    expect(wrapper.text()).not.toContain('offline')

    setOnline(false)
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('Você está offline')

    setOnline(true)
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).not.toContain('Você está offline')
  })

  it('só ativa a nova versão quando o estudante pede', async () => {
    needRefresh.value = true
    const wrapper = mount(PwaStatus)

    expect(updateServiceWorker).not.toHaveBeenCalled()
    await wrapper.get('button.primary').trigger('click')
    expect(updateServiceWorker).toHaveBeenCalledWith(true)
  })

  it('permite adiar a atualização', async () => {
    needRefresh.value = true
    const wrapper = mount(PwaStatus)

    await wrapper.get('button:not(.primary)').trigger('click')
    expect(needRefresh.value).toBe(false)
    expect(wrapper.text()).not.toContain('Nova versão')
  })
})
