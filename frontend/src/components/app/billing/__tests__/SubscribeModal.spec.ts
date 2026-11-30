import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type {
  api as Api,
  BillingStatus,
  PixCharge,
  PlanDefinition,
  SubscriptionView,
} from '@/lib/api'

// Fronteira HTTP simulada de forma explícita (mesmo padrão dos outros modais);
// a store de cobrança e a de conta são as reais.
const mocks = vi.hoisted(() => ({
  subscribe: vi.fn<(typeof Api)['subscribe']>(),
  getMySubscription: vi.fn<(typeof Api)['getMySubscription']>(),
  getMySubscriptionPix: vi.fn<(typeof Api)['getMySubscriptionPix']>(),
  getCardEncryptionKey: vi.fn<(typeof Api)['getCardEncryptionKey']>(),
}))
vi.mock('@/lib/api', () => ({
  api: mocks,
  ApiError: class ApiError extends Error {
    constructor(
      public readonly status: number,
      public readonly code: string | undefined,
      message: string,
    ) {
      super(message)
    }
  },
}))

import { ApiError } from '@/lib/api'
import SubscribeModal from '../SubscribeModal.vue'
import { useAuthStore } from '@/stores/auth'
import { useBillingStore } from '@/stores/billing'
import { useUiStore } from '@/stores/ui'

const PRO: PlanDefinition = {
  id: 'pro',
  name: 'Pro',
  priceCents: 1999,
  featured: true,
  description: 'Plano de teste',
  limits: {
    objectives: 3,
    activeSubjects: null,
    aiQuestionsPerDay: null,
    aiTokensPerMonth: 1,
    aiResponseMaxChars: 1,
    learningAssistPerDay: null,
    conversationHistory: 1,
  },
  features: [],
}
const PIX: PixCharge = {
  qrCodeBase64: 'iVBORw0KGgo=',
  copyPaste: '00020126-pix-de-teste',
  expirationDate: '2026-11-09',
}

function subscription(over: Partial<SubscriptionView> = {}): SubscriptionView {
  return {
    id: 'sub-1',
    plan: 'pro',
    method: 'PIX',
    status: 'AWAITING_PAYMENT',
    paidUntil: null,
    checkoutUrl: null,
    hasAccess: false,
    ...over,
  }
}

function status(over: Partial<BillingStatus> = {}): BillingStatus {
  return { plan: 'free', subscription: subscription(), syncFailed: false, ...over }
}

async function openModal() {
  const wrapper = mount(SubscribeModal, {
    props: {
      plan: PRO,
      open: false,
      'onUpdate:open': (v: boolean) => wrapper.setProps({ open: v }),
    },
    global: { stubs: { teleport: true } },
  })
  await wrapper.setProps({ open: true })
  await flushPromises()
  return wrapper
}

describe('SubscribeModal', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    useAuthStore().user = { id: 'acc-1', plan: 'free' } as never
  })

  it('PIX: envia só plano, meio e documento (nunca preço) e mostra o QR Code', async () => {
    mocks.subscribe.mockResolvedValue({ ...status(), pix: PIX })
    const wrapper = await openModal()
    expect(wrapper.text()).toContain('R$')
    await wrapper.get('#sub-cpf').setValue('123.456.789-09')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(mocks.subscribe).toHaveBeenCalledWith({
      plan: 'pro',
      method: 'PIX',
      cpfCnpj: '12345678909',
    })
    expect(wrapper.get('img').attributes('src')).toBe(`data:image/png;base64,${PIX.qrCodeBase64}`)
    expect((wrapper.get('#pix-code').element as HTMLTextAreaElement).value).toBe(PIX.copyPaste)
    // Gerar o PIX não libera o plano: só a confirmação do backend faz isso.
    expect(useAuthStore().user?.plan).toBe('free')
  })

  it('PIX sem QR na resposta busca a cobrança pendente', async () => {
    mocks.subscribe.mockResolvedValue({ ...status(), pix: null })
    mocks.getMySubscriptionPix.mockResolvedValue(PIX)
    const wrapper = await openModal()
    await wrapper.get('#sub-cpf').setValue('12345678909')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.getMySubscriptionPix).toHaveBeenCalledOnce()
    expect(wrapper.find('img').exists()).toBe(true)
  })

  it('PIX criado mas QR indisponível mostra o erro em vez de silenciar', async () => {
    mocks.subscribe.mockResolvedValue({ ...status(), pix: null })
    mocks.getMySubscriptionPix.mockRejectedValue(
      new ApiError(503, undefined, 'Os pagamentos estão indisponíveis agora.'),
    )
    const wrapper = await openModal()
    await wrapper.get('#sub-cpf').setValue('12345678909')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toBe('Os pagamentos estão indisponíveis agora.')
  })

  async function fillCard(wrapper: Awaited<ReturnType<typeof openModal>>) {
    await wrapper.get('input[value="CREDIT_CARD"]').setValue(true)
    await wrapper.get('#sub-cpf').setValue('12345678909')
    await wrapper.get('#sub-phone').setValue('11987654321')
    await wrapper.get('#sub-cep').setValue('01001000')
    await wrapper.get('#sub-address').setValue('Rua de Teste')
    await wrapper.get('#sub-number').setValue('10')
    await wrapper.get('#sub-province').setValue('Centro')
    await wrapper.get('#sub-card-number').setValue('4111111111111111')
    await wrapper.get('#sub-card-name').setValue('ALUNO TESTE')
    await wrapper.get('#sub-card-month').setValue('7')
    await wrapper.get('#sub-card-year').setValue(String(new Date().getFullYear() + 2))
    await wrapper.get('#sub-card-ccv').setValue('123')
  }

  it('cartão: cifra no navegador, cobra ao clicar em pagar e nunca envia o número em claro', async () => {
    const pair = await crypto.subtle.generateKey(
      {
        name: 'RSA-OAEP',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['wrapKey', 'unwrapKey'],
    )
    const spki = btoa(
      String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey))),
    )
    mocks.getCardEncryptionKey.mockResolvedValue({
      kid: 'a1b2c3d4e5f60718',
      alg: 'RSA-OAEP-256+A256GCM',
      spki,
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
    mocks.subscribe.mockResolvedValue({
      ...status({
        plan: 'pro',
        subscription: subscription({ method: 'CREDIT_CARD', status: 'ACTIVE', hasAccess: true }),
      }),
      pix: null,
    })
    const toast = vi.spyOn(useUiStore(), 'toast')
    try {
      const wrapper = await openModal()
      // Nada é criado só por escolher cartão ou digitar.
      await fillCard(wrapper)
      expect(mocks.subscribe).not.toHaveBeenCalled()
      expect(wrapper.get('[data-testid="card-brand"]').text()).toBe('Visa')
      const numberInput = wrapper.get('#sub-card-number')
      const shown = () => (numberInput.element as HTMLInputElement).value
      expect(shown()).toBe('4111 •••• •••• 1111')
      await numberInput.trigger('focus')
      expect(shown()).toBe('4111 1111 1111 1111')
      await numberInput.trigger('blur')
      expect(shown()).toBe('4111 •••• •••• 1111')
      expect(wrapper.get('button[type="submit"]').text()).toContain('Pagar R$')
      await wrapper.get('form').trigger('submit')
      await flushPromises()

      await vi.waitFor(() => expect(mocks.subscribe).toHaveBeenCalledOnce())
      await flushPromises()
      const input = mocks.subscribe.mock.calls[0]![0]
      expect(input).toMatchObject({
        plan: 'pro',
        method: 'CREDIT_CARD',
        cpfCnpj: '12345678909',
        holderName: 'ALUNO TESTE',
        mobilePhone: '11987654321',
        postalCode: '01001000',
        address: 'Rua de Teste',
        addressNumber: '10',
        province: 'Centro',
      })
      expect(JSON.stringify(input)).not.toContain('4111111111111111')

      // Abre o envelope como a Aurora Payments faz: só com a chave privada e o id da conta.
      const env = input.encryptedCard!
      const bytes = (v: string) => Uint8Array.from(atob(v), (c) => c.charCodeAt(0))
      const aes = await crypto.subtle.unwrapKey(
        'raw',
        bytes(env.key),
        pair.privateKey,
        { name: 'RSA-OAEP' },
        'AES-GCM',
        false,
        ['decrypt'],
      )
      const open = (aad: string) =>
        crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: bytes(env.iv), additionalData: new TextEncoder().encode(aad) },
          aes,
          bytes(env.data),
        )
      const plain = JSON.parse(new TextDecoder().decode(await open('acc-1')))
      expect(plain).toMatchObject({
        holderName: 'ALUNO TESTE',
        number: '4111111111111111',
        expiryMonth: '07',
        ccv: '123',
      })
      await expect(open('outra-conta')).rejects.toMatchObject({ name: 'OperationError' })

      expect(useAuthStore().user?.plan).toBe('pro')
      expect(toast).toHaveBeenCalledWith('Plano Pro liberado')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('corrigir um dígito no meio do número mantém o cursor no lugar', async () => {
    const wrapper = await openModal()
    await fillCard(wrapper)
    const input = wrapper.get('#sub-card-number').element as HTMLInputElement
    document.body.appendChild(input)
    input.focus()
    await flushPromises()
    // Apaga o 5º dígito: a máscara reagrupa e o cursor fica logo depois do 4º dígito
    // (antes do espaço, para o próximo Backspace apagar um dígito e não o espaço).
    input.value = '4111 111 1111 1111'
    input.setSelectionRange(5, 5)
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    expect(input.value).toBe('4111 1111 1111 111')
    expect(input.selectionStart).toBe(4)
    input.remove()
  })

  it('cartão inválido não chama o servidor; recusa mostra o erro e limpa o cartão', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
    try {
      const wrapper = await openModal()
      await fillCard(wrapper)
      await wrapper.get('#sub-card-number').setValue('4111111111111112')
      await wrapper.get('form').trigger('submit')
      await flushPromises()
      expect(wrapper.get('[role="alert"]').text()).toBe('Confira o número do cartão.')
      expect(mocks.getCardEncryptionKey).not.toHaveBeenCalled()
      expect(mocks.subscribe).not.toHaveBeenCalled()

      mocks.getCardEncryptionKey.mockRejectedValue(
        new ApiError(503, undefined, 'Os pagamentos estão indisponíveis agora.'),
      )
      await wrapper.get('#sub-card-number').setValue('4111111111111111')
      await wrapper.get('form').trigger('submit')
      await flushPromises()
      expect(wrapper.get('[role="alert"]').text()).toBe('Os pagamentos estão indisponíveis agora.')
      expect(mocks.subscribe).not.toHaveBeenCalled()
      expect((wrapper.get('#sub-card-ccv').element as HTMLInputElement).value).toBe('')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('formata CPF, celular e CEP e preenche o endereço pela BrasilAPI', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          street: 'Praça da Sé',
          neighborhood: 'Sé',
          city: 'São Paulo',
          state: 'SP',
        }),
      }),
    )
    try {
      const wrapper = await openModal()
      await wrapper.get('input[value="CREDIT_CARD"]').setValue(true)
      await wrapper.get('#sub-cpf').setValue('12345678909')
      await wrapper.get('#sub-phone').setValue('11987654321')
      await wrapper.get('#sub-cep').setValue('01001000')
      await flushPromises()
      const value = (id: string) => (wrapper.get(id).element as HTMLInputElement).value
      expect(value('#sub-cpf')).toBe('123.456.789-09')
      expect(value('#sub-phone')).toBe('(11) 98765-4321')
      expect(value('#sub-cep')).toBe('01001-000')
      expect(value('#sub-address')).toBe('Praça da Sé')
      expect(value('#sub-province')).toBe('Sé')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('CNPJ preenche empresa, telefone e endereço pela BrasilAPI sem apagar o que foi digitado', async () => {
    const fetch = vi.fn<(url: string) => Promise<unknown>>((url: string) =>
      Promise.resolve(
        url.includes('/cnpj/v1/')
          ? {
              ok: true,
              json: async () => ({
                razao_social: 'EMPRESA TESTE LTDA',
                nome_fantasia: 'TESTE ESTUDOS',
                cep: '01001000',
                descricao_tipo_de_logradouro: 'PRACA',
                logradouro: 'DA SE',
                numero: '100',
                bairro: 'SE',
                ddd_telefone_1: '1133334444',
              }),
            }
          : { ok: false },
      ),
    )
    vi.stubGlobal('fetch', fetch)
    try {
      const wrapper = await openModal()
      await wrapper.get('input[value="CREDIT_CARD"]').setValue(true)
      await wrapper.get('#sub-number').setValue('7')
      await wrapper.get('#sub-cpf').setValue('12345678000195')
      await flushPromises()
      const value = (id: string) => (wrapper.get(id).element as HTMLInputElement).value
      expect(fetch.mock.calls[0]![0]).toBe('https://brasilapi.com.br/api/cnpj/v1/12345678000195')
      expect(wrapper.get('[data-testid="cnpj-company"]').text()).toBe('TESTE ESTUDOS')
      expect(value('#sub-phone')).toBe('(11) 3333-4444')
      expect(value('#sub-cep')).toBe('01001-000')
      expect(value('#sub-address')).toBe('PRACA DA SE')
      expect(value('#sub-province')).toBe('SE')
      expect(value('#sub-number')).toBe('7')

      await wrapper.get('#sub-cpf').setValue('12345678909')
      await flushPromises()
      expect(wrapper.find('[data-testid="cnpj-company"]').exists()).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('mostra o erro do backend e mantém o formulário', async () => {
    mocks.subscribe.mockRejectedValue(
      new ApiError(409, undefined, 'Há uma assinatura aguardando pagamento.'),
    )
    const wrapper = await openModal()
    await wrapper.get('#sub-cpf').setValue('12345678909')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toBe('Há uma assinatura aguardando pagamento.')
    expect(wrapper.find('#sub-cpf').exists()).toBe(true)
  })

  it('"Já paguei" confirmado no backend libera o plano, fecha e avisa', async () => {
    mocks.subscribe.mockResolvedValue({ ...status(), pix: PIX })
    mocks.getMySubscription.mockResolvedValue(
      status({
        plan: 'pro',
        subscription: subscription({ status: 'ACTIVE', paidUntil: '2026-12-08', hasAccess: true }),
      }),
    )
    const toast = vi.spyOn(useUiStore(), 'toast')
    const wrapper = await openModal()
    await wrapper.get('#sub-cpf').setValue('12345678909')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    await wrapper.get('button.primary-button').trigger('click')
    await flushPromises()

    expect(useAuthStore().user?.plan).toBe('pro')
    expect(toast).toHaveBeenCalledWith('Plano Pro liberado')
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('"Já paguei" ainda pendente ou sem sincronia explica e continua no QR', async () => {
    mocks.subscribe.mockResolvedValue({ ...status(), pix: PIX })
    mocks.getMySubscription.mockResolvedValueOnce(status())
    mocks.getMySubscription.mockResolvedValueOnce(status({ syncFailed: true }))
    const wrapper = await openModal()
    await wrapper.get('#sub-cpf').setValue('12345678909')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    await wrapper.get('button.primary-button').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('ainda não foi confirmado')

    await wrapper.get('button.primary-button').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Não conseguimos consultar')
    expect(wrapper.find('img').exists()).toBe(true)
    expect(useAuthStore().user?.plan).toBe('free')
  })

  it('"Já paguei" com falha na consulta não diz "não confirmado" com estado antigo', async () => {
    mocks.subscribe.mockResolvedValue({ ...status(), pix: PIX })
    mocks.getMySubscription.mockRejectedValueOnce(new Error('offline'))
    const wrapper = await openModal()
    await wrapper.get('#sub-cpf').setValue('12345678909')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    await wrapper.get('button.primary-button').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Não conseguimos consultar')
  })

  it('PIX pendente de outro plano não mostra aquele QR no modal deste plano', async () => {
    const billing = useBillingStore()
    billing.subscription = subscription({ plan: 'apex' })
    billing.pix = PIX
    const wrapper = await openModal()
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.find('#sub-cpf').exists()).toBe(true)
  })

  it('Esc fecha o modal', async () => {
    const wrapper = await openModal()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(wrapper.emitted('update:open')?.slice(-1)[0]).toEqual([false])
  })
})
