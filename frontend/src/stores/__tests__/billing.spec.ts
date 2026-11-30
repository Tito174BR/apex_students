import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ApiError, type api as Api, type SubscriptionView } from '@/lib/api'
import { useAuthStore } from '../auth'
import { useBillingStore } from '../billing'

const { getMySubscription, subscribe, getMySubscriptionPix, cancelMySubscription } = vi.hoisted(
  () => ({
    getMySubscription: vi.fn<(typeof Api)['getMySubscription']>(),
    subscribe: vi.fn<(typeof Api)['subscribe']>(),
    getMySubscriptionPix: vi.fn<(typeof Api)['getMySubscriptionPix']>(),
    cancelMySubscription: vi.fn<(typeof Api)['cancelMySubscription']>(),
  }),
)
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  api: { getMySubscription, subscribe, getMySubscriptionPix, cancelMySubscription },
}))

const pending: SubscriptionView = {
  id: 'sub-1',
  plan: 'pro',
  method: 'PIX',
  status: 'AWAITING_PAYMENT',
  paidUntil: null,
  checkoutUrl: null,
  hasAccess: false,
}

describe('useBillingStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    useAuthStore().user = { id: 'user-a', plan: 'free' } as never
    vi.clearAllMocks()
  })

  it('PIX: guarda o QR e só espelha o plano que o servidor devolve', async () => {
    subscribe.mockResolvedValue({
      plan: 'free',
      subscription: pending,
      syncFailed: false,
      pix: { qrCodeBase64: 'iVBOR', copyPaste: '0002', expirationDate: '2026-10-20' },
    })
    const billing = useBillingStore()
    const result = await billing.subscribe({ plan: 'pro', method: 'PIX', cpfCnpj: '12345678909' })

    expect(result.ok).toBe(true)
    expect(billing.pix?.copyPaste).toBe('0002')
    expect(billing.awaitingPayment).toBe(true)
    expect(useAuthStore().plan).toBe('free')
  })

  it('pagamento confirmado na consulta libera o plano na conta logada', async () => {
    getMySubscription.mockResolvedValue({
      plan: 'pro',
      subscription: { ...pending, status: 'ACTIVE', paidUntil: '2026-11-19', hasAccess: true },
      syncFailed: false,
    })
    const billing = useBillingStore()
    await billing.load()
    expect(billing.status).toBe('ready')
    expect(useAuthStore().plan).toBe('pro')
    expect(billing.awaitingPayment).toBe(false)
  })

  it('mostra a mensagem do servidor quando a assinatura é recusada', async () => {
    subscribe.mockRejectedValue(
      new ApiError(409, undefined, 'Este plano ainda não está disponível para assinatura.'),
    )
    const result = await useBillingStore().subscribe({
      plan: 'apex',
      method: 'PIX',
      cpfCnpj: '12345678909',
    })
    expect(result).toEqual({
      ok: false,
      error: 'Este plano ainda não está disponível para assinatura.',
    })
  })
})
