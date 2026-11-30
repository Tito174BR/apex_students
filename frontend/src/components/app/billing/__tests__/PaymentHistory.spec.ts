import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { api as Api, PaymentHistoryItem } from '@/lib/api'

// Fronteira HTTP simulada de forma explícita, como nos outros specs de cobrança.
const mocks = vi.hoisted(() => ({
  getMySubscriptionPayments: vi.fn<(typeof Api)['getMySubscriptionPayments']>(),
}))
vi.mock('@/lib/api', () => ({ api: mocks }))

import PaymentHistory from '../PaymentHistory.vue'

const paid: PaymentHistoryItem = {
  id: 'pay-1',
  plan: 'pro',
  method: 'PIX',
  dueDate: '2026-11-10',
  amountCents: 1999,
  state: 'PAID',
  paidAt: '2026-11-09',
  receiptUrl: 'https://www.asaas.com/comprovantes/abc',
}

describe('PaymentHistory', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lista cobranças com estado, valor, data paga e link do comprovante', async () => {
    mocks.getMySubscriptionPayments.mockResolvedValue({
      items: [paid, { ...paid, id: 'pay-2', state: 'OVERDUE', paidAt: null, receiptUrl: null }],
    })
    const wrapper = mount(PaymentHistory)
    await flushPromises()

    const rows = wrapper.findAll('[data-testid="payment-row"]')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.text()).toContain('Pago')
    expect(rows[0]!.text()).toContain('pago em 09/11/2026')
    expect(rows[0]!.text()).toMatch(/R\$\s?19,99/)
    const link = rows[0]!.get('a')
    expect(link.attributes('href')).toBe(paid.receiptUrl)
    expect(link.attributes('rel')).toContain('noopener')
    expect(rows[1]!.text()).toContain('Atrasado')
    expect(rows[1]!.text()).toContain('vence em 10/11/2026')
    expect(rows[1]!.find('a').exists()).toBe(false)
  })

  it('mostra estado vazio e erro com nova tentativa', async () => {
    mocks.getMySubscriptionPayments.mockRejectedValueOnce(new Error('offline'))
    const wrapper = mount(PaymentHistory)
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Não foi possível carregar')

    mocks.getMySubscriptionPayments.mockResolvedValueOnce({ items: [] })
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Nenhuma cobrança ainda.')
  })
})
