import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import type { ApiError as ApiErrorType } from '@/lib/api'

const mocks = vi.hoisted(() => ({ verifyEmail: vi.fn<(token: string) => Promise<void>>() }))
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
import VerifyEmailView from '../VerifyEmailView.vue'
import { useAuthStore } from '@/stores/auth'

async function open(query: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/dashboard', name: 'dashboard', component: { template: '<div />' } },
      { path: '/verificar-email', component: VerifyEmailView },
    ],
  })
  await router.push(`/verificar-email${query}`)
  await router.isReady()
  const wrapper = mount(VerifyEmailView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe('VerifyEmailView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('confirma o e-mail com o token do link e mostra o sucesso', async () => {
    mocks.verifyEmail.mockResolvedValue(undefined)
    const wrapper = await open('?token=abc123')
    expect(mocks.verifyEmail).toHaveBeenCalledWith('abc123')
    expect(wrapper.get('[data-testid="verify-title"]').text()).toBe('E-mail confirmado!')
  })

  it('limpa a pendência de quem está logado', async () => {
    mocks.verifyEmail.mockResolvedValue(undefined)
    const auth = useAuthStore()
    auth.user = {
      id: 'u',
      name: 'Ana',
      email: 'a@a.com',
      emailVerified: false,
      emailVerificationPending: true,
      beta: null,
      username: 'ana',
      discriminator: '0001',
      birthDate: '',
      avatarUrl: null,
      role: 'STUDENT',
      hasPassword: true,
    }
    await open('?token=abc123')
    expect(auth.needsEmailVerification).toBe(false)
  })

  it('link inválido ou expirado explica e oferece o suporte', async () => {
    mocks.verifyEmail.mockRejectedValue(new ApiError(400, 'INVALID_VERIFICATION_TOKEN', 'x'))
    const wrapper = await open('?token=velho')
    expect(wrapper.get('[data-testid="verify-title"]').text()).toBe('Não foi possível confirmar')
    expect(wrapper.text()).toContain('já foi usado ou expirou')
    expect(wrapper.text()).toContain('suporte@sistemasapex.com.br')
  })

  it('sem token no endereço, nem chama o servidor', async () => {
    const wrapper = await open('')
    expect(mocks.verifyEmail).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('incompleto')
  })

  it('erro do servidor pede para tentar de novo, sem acusar o link', async () => {
    mocks.verifyEmail.mockRejectedValue(new ApiError(500, undefined, 'boom') as ApiErrorType)
    const wrapper = await open('?token=abc')
    expect(wrapper.text()).toContain('Tente de novo')
    expect(wrapper.text()).not.toContain('inválido ou expirou')
  })
})
