import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  openSupportTicket: vi.fn<(input: unknown) => Promise<unknown>>(),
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
import ContactForm from '../ContactForm.vue'
import { useAuthStore } from '@/stores/auth'

async function fill(wrapper: ReturnType<typeof mount>) {
  await wrapper.find('input[type="text"]').setValue('Ana Souza')
  await wrapper.find('input[type="email"]').setValue('ana@exemplo.com')
  const inputs = wrapper.findAll('input[type="text"]')
  await inputs[1]!.setValue('Não consigo entrar')
  await wrapper.find('textarea').setValue('Meu login não funciona desde ontem.')
}

describe('ContactForm', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('só habilita o envio com os campos válidos', async () => {
    const wrapper = mount(ContactForm)
    const button = wrapper.get('button[type="submit"]')
    expect(button.attributes('disabled')).toBeDefined()
    await fill(wrapper)
    expect(button.attributes('disabled')).toBeUndefined()
  })

  it('preenche nome e e-mail de quem está logado', () => {
    const auth = useAuthStore()
    auth.user = { id: 'u1', name: 'Bia Lima', email: 'bia@x.com' } as never
    const wrapper = mount(ContactForm)
    expect((wrapper.find('input[type="email"]').element as HTMLInputElement).value).toBe(
      'bia@x.com',
    )
  })

  it('envia e mostra o protocolo', async () => {
    mocks.openSupportTicket.mockResolvedValue({ ok: true, protocol: 'ABCD1234' })
    const wrapper = mount(ContactForm, { props: { initialCategory: 'lgpd' } })
    await fill(wrapper)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mocks.openSupportTicket).toHaveBeenCalledWith({
      name: 'Ana Souza',
      email: 'ana@exemplo.com',
      category: 'lgpd',
      subject: 'Não consigo entrar',
      message: 'Meu login não funciona desde ontem.',
      website: '',
    })
    expect(wrapper.get('[data-testid="contact-protocol"]').text()).toBe('ABCD1234')
    await wrapper.get('[data-testid="contact-done"] button').trigger('click')
    expect(wrapper.find('form').exists()).toBe(true)
  })

  it('mostra a mensagem do servidor em erro 4xx e uma genérica em 5xx', async () => {
    const wrapper = mount(ContactForm)
    await fill(wrapper)
    mocks.openSupportTicket.mockRejectedValueOnce(new ApiError(400, undefined, 'Informe seu nome.'))
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[data-testid="contact-error"]').text()).toBe('Informe seu nome.')
    mocks.openSupportTicket.mockRejectedValueOnce(new ApiError(503, undefined, 'x'))
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[data-testid="contact-error"]').text()).toContain('Tente de novo')
  })
})
