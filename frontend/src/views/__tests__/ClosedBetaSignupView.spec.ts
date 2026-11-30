import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

vi.mock('@/lib/env', () => ({ captchaRequired: false }))

import ClosedBetaSignupView from '../ClosedBetaSignupView.vue'

async function open(url: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/comecar', component: { template: '<div />' } },
      { path: '/dashboard', component: { template: '<div />' } },
      { path: '/beta', component: ClosedBetaSignupView },
    ],
  })
  await router.push(url)
  await router.isReady()
  const auth = useAuthStore()
  vi.spyOn(auth, 'ensureSession').mockResolvedValue(false)
  const wrapper = mount(ClosedBetaSignupView, {
    global: {
      plugins: [router],
      stubs: { HCaptchaWidget: { template: '<div />', methods: { reset() {} } } },
    },
  })
  await flushPromises()
  return { wrapper, router, auth }
}

async function fill(wrapper: Awaited<ReturnType<typeof open>>['wrapper']) {
  await wrapper.get('#beta-name').setValue(' Ana ')
  await wrapper.get('#beta-birthdate').setValue('2000-01-01')
  await wrapper.get('#beta-password').setValue('senha-forte-1')
  await wrapper.get('#beta-password-confirmation').setValue('senha-forte-1')
  await wrapper.get('#beta-terms').setValue(true)
}

beforeEach(() => setActivePinia(createPinia()))

describe('ClosedBetaSignupView', () => {
  it('usa o e-mail e o token do link, cadastra e segue para montar o plano', async () => {
    const { wrapper, router, auth } = await open(
      '/beta#convite=tok-_1&email=ana%2Bbeta%40exemplo.com',
    )
    const field = wrapper.get('#beta-email').element as HTMLInputElement
    expect(field.value).toBe('ana+beta@exemplo.com')
    expect(field.readOnly).toBe(true)
    const register = vi.spyOn(auth, 'register').mockResolvedValue(true)
    await fill(wrapper)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Ana',
        email: 'ana+beta@exemplo.com',
        acceptedTerms: true,
        closedBetaInviteToken: 'tok-_1',
      }),
    )
    expect(router.currentRoute.value.path).toBe('/dashboard')
  })

  it('mostra o erro da API e fica na página', async () => {
    const { wrapper, router, auth } = await open('/beta#convite=tok&email=ana%40exemplo.com')
    vi.spyOn(auth, 'register').mockImplementation(async () => {
      auth.registerError = 'Link de convite inválido ou encerrado. Peça um novo convite.'
      return false
    })
    await fill(wrapper)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[data-testid="beta-signup-error"]').text()).toContain('convite')
    expect(router.currentRoute.value.path).toBe('/beta')
  })

  it('sem o token no link, avisa e não mostra o formulário', async () => {
    const { wrapper } = await open('/beta#email=ana%40exemplo.com')
    expect(wrapper.find('[data-testid="beta-signup-invalid-link"]').exists()).toBe(true)
    expect(wrapper.find('form').exists()).toBe(false)
  })
})
