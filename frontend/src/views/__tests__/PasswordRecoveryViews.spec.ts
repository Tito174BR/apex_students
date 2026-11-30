import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'

const mocks = vi.hoisted(() => ({
  forgotPassword: vi.fn<(email: string, captcha?: string) => Promise<void>>(),
  resetPassword: vi.fn<(token: string, password: string) => Promise<void>>(),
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

vi.mock('@/lib/env', () => ({ captchaRequired: false }))

import { ApiError } from '@/lib/api'
import ForgotPasswordView from '../ForgotPasswordView.vue'
import ResetPasswordView from '../ResetPasswordView.vue'

async function open(component: object, path: string, url: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/esqueci-senha', component: { template: '<div />' } },
      { path, component },
    ],
  })
  await router.push(url)
  await router.isReady()
  const wrapper = mount(component, {
    global: {
      plugins: [router],
      stubs: { HCaptchaWidget: { template: '<div />', methods: { reset() {} } } },
    },
  })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

describe('ForgotPasswordView', () => {
  it('envia o e-mail e mostra a confirmação neutra', async () => {
    mocks.forgotPassword.mockResolvedValue()
    const wrapper = await open(ForgotPasswordView, '/esqueci-senha', '/esqueci-senha')
    await wrapper.get('#forgot-email').setValue(' ana@example.com ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.forgotPassword).toHaveBeenCalledWith('ana@example.com', undefined)
    expect(wrapper.find('[data-testid="forgot-sent"]').exists()).toBe(true)
  })

  it('429 pede para aguardar e mantém o formulário', async () => {
    mocks.forgotPassword.mockRejectedValue(new ApiError(429, undefined, 'x'))
    const wrapper = await open(ForgotPasswordView, '/esqueci-senha', '/esqueci-senha')
    await wrapper.get('#forgot-email').setValue('ana@example.com')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[data-testid="forgot-error"]').text()).toContain('Aguarde')
  })
})

describe('ResetPasswordView', () => {
  const url = '/redefinir-senha?token=abc'

  it('sem token no link mostra link inválido', async () => {
    const wrapper = await open(ResetPasswordView, '/redefinir-senha', '/redefinir-senha')
    expect(wrapper.find('[data-testid="reset-invalid"]').exists()).toBe(true)
  })

  it('valida confirmação e tamanho antes de chamar a API', async () => {
    const wrapper = await open(ResetPasswordView, '/redefinir-senha', url)
    await wrapper.get('#reset-password').setValue('curta')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.get('[data-testid="reset-error"]').text()).toContain('pelo menos 8')
    await wrapper.get('#reset-password').setValue('novaSenha123')
    await wrapper.get('#reset-confirmation').setValue('outraSenha123')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.get('[data-testid="reset-error"]').text()).toContain('não conferem')
    expect(mocks.resetPassword).not.toHaveBeenCalled()
  })

  it('troca a senha com o token do link', async () => {
    mocks.resetPassword.mockResolvedValue()
    const wrapper = await open(ResetPasswordView, '/redefinir-senha', url)
    await wrapper.get('#reset-password').setValue('novaSenha123')
    await wrapper.get('#reset-confirmation').setValue('novaSenha123')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.resetPassword).toHaveBeenCalledWith('abc', 'novaSenha123')
    expect(wrapper.find('[data-testid="reset-done"]').exists()).toBe(true)
  })

  it('INVALID_RESET_TOKEN mostra link inválido', async () => {
    mocks.resetPassword.mockRejectedValue(new ApiError(400, 'INVALID_RESET_TOKEN', 'x'))
    const wrapper = await open(ResetPasswordView, '/redefinir-senha', url)
    await wrapper.get('#reset-password').setValue('novaSenha123')
    await wrapper.get('#reset-confirmation').setValue('novaSenha123')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[data-testid="reset-invalid"]').exists()).toBe(true)
  })
})
