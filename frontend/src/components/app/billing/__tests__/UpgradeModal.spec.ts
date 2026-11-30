import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type PlanDefinition } from '@/lib/api'
import { useUiStore } from '@/stores/ui'
import UpgradeModal from '../UpgradeModal.vue'

const pro = { id: 'pro', priceCents: 1990 } as unknown as PlanDefinition

function open() {
  const wrapper = mount(UpgradeModal, {
    global: {
      stubs: {
        SubscribeModal: {
          props: ['open', 'plan'],
          template: '<i data-testid="sub" :data-open="open" />',
        },
      },
    },
  })
  useUiStore().openUpgrade('hearts')
  return wrapper
}

describe('UpgradeModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    setActivePinia(createPinia())
  })

  it('com os planos carregados, "Conhecer o plano" fecha o anúncio e abre a assinatura', async () => {
    vi.spyOn(api, 'getPlans').mockResolvedValue({ items: [pro] } as never)
    const wrapper = open()
    await flushPromises()
    await wrapper.get('[data-testid=upgrade-subscribe]').trigger('click')
    await flushPromises()
    expect(useUiStore().upgradeReason).toBeNull()
    expect(wrapper.get('[data-testid=sub]').attributes('data-open')).toBe('true')
  })

  it('sem planos o botão fica desligado e a próxima abertura tenta carregar de novo', async () => {
    const getPlans = vi.spyOn(api, 'getPlans').mockRejectedValueOnce(new Error('fora'))
    const wrapper = open()
    await flushPromises()
    expect(wrapper.get('[data-testid=upgrade-subscribe]').attributes('disabled')).toBeDefined()
    useUiStore().closeUpgrade()
    await flushPromises()
    getPlans.mockResolvedValue({ items: [pro] } as never)
    useUiStore().openUpgrade('hearts')
    await flushPromises()
    expect(getPlans).toHaveBeenCalledTimes(2)
    expect(wrapper.get('[data-testid=upgrade-subscribe]').attributes('disabled')).toBeUndefined()
  })
})
