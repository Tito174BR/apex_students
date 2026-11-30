import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { api as Api, PlanDefinition, SubscriptionView } from '@/lib/api'

// Fronteira HTTP simulada; as stores de conta e de cobrança são as reais.
const mocks = vi.hoisted(() => ({
  getPlans: vi.fn<(typeof Api)['getPlans']>(),
  getMySubscription: vi.fn<(typeof Api)['getMySubscription']>(),
  getMySubscriptionPix: vi.fn<(typeof Api)['getMySubscriptionPix']>(),
  getMySubscriptionPayments: vi.fn<(typeof Api)['getMySubscriptionPayments']>(),
  cancelMySubscription: vi.fn<(typeof Api)['cancelMySubscription']>(),
}))
vi.mock('@/lib/api', () => ({ api: mocks, ApiError: class ApiError extends Error {} }))

import BillingSettings from '../BillingSettings.vue'
import { useAuthStore } from '@/stores/auth'

const limits = {
  objectives: 3,
  activeSubjects: null,
  aiQuestionsPerDay: null,
  aiTokensPerMonth: 1,
  aiResponseMaxChars: 1,
  learningAssistPerDay: null,
  conversationHistory: 1,
}
const plan = (id: PlanDefinition['id'], name: string, priceCents: number): PlanDefinition => ({
  id,
  name,
  priceCents,
  featured: false,
  description: '',
  limits,
  features: [],
})
const PLANS = [plan('free', 'Gratuito', 0), plan('pro', 'Pro', 1999), plan('apex', 'Apex', 3999)]

function subscription(over: Partial<SubscriptionView> = {}): SubscriptionView {
  return {
    id: 'sub-1',
    plan: 'pro',
    method: 'CREDIT_CARD',
    status: 'ACTIVE',
    paidUntil: '2026-12-15',
    checkoutUrl: null,
    hasAccess: true,
    ...over,
  }
}

async function mountTab() {
  const wrapper = mount(BillingSettings, {
    global: { stubs: { teleport: true, RouterLink: { template: '<a><slot /></a>' } } },
  })
  await flushPromises()
  return wrapper
}

describe('BillingSettings (aba Plano e pagamentos)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    useAuthStore().user = { id: 'acc-1', plan: 'free' } as never
    mocks.getPlans.mockResolvedValue({ items: PLANS })
    mocks.getMySubscriptionPayments.mockResolvedValue({ items: [] })
  })

  it('mostra o plano do servidor, a forma de pagamento e até quando o acesso vale', async () => {
    mocks.getMySubscription.mockResolvedValue({
      plan: 'pro',
      subscription: subscription(),
      syncFailed: false,
    })
    const wrapper = await mountTab()

    expect(wrapper.get('[data-testid=billing-current-plan]').text()).toContain('Pro')
    expect(wrapper.get('[data-testid=billing-method]').text()).toBe('Cartão de crédito')
    expect(wrapper.text()).toContain('14/12/2026')
    // Só o Apex pode ser assinado: o Pro já é o plano e o gratuito vem com a conta.
    const buttons = wrapper.findAll('[data-testid=billing-subscribe]')
    expect(buttons.map((b) => b.text())).toEqual(['Assinar Apex'])
    expect(wrapper.find('[data-testid=billing-cancel]').exists()).toBe(true)
  })

  it('cobrança pendente oferece pagar agora e abre o modal de assinatura', async () => {
    mocks.getMySubscription.mockResolvedValue({
      plan: 'free',
      subscription: subscription({
        method: 'PIX',
        status: 'AWAITING_PAYMENT',
        hasAccess: false,
        paidUntil: null,
      }),
      syncFailed: false,
    })
    mocks.getMySubscriptionPix.mockResolvedValue({
      qrCodeBase64: 'iVBORw0KGgo=',
      copyPaste: '000201-pix',
      expirationDate: '2026-11-20',
    })
    const wrapper = await mountTab()

    await wrapper.get('[data-testid=billing-pay]').trigger('click')
    await flushPromises()
    expect(mocks.getMySubscriptionPix).toHaveBeenCalled()
    expect(wrapper.emitted('update:dialogOpen')).toContainEqual([true])
    expect(wrapper.find('#pix-code').exists()).toBe(true)
  })
})
