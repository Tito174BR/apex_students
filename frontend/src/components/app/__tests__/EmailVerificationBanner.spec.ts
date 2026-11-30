import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import EmailVerificationBanner from '../EmailVerificationBanner.vue'
import { useAuthStore, type AuthUser } from '@/stores/auth'

const user = (pending: boolean): AuthUser => ({
  id: 'u',
  name: 'Ana',
  email: 'ana@exemplo.com',
  emailVerified: !pending,
  emailVerificationPending: pending,
  beta: null,
  username: 'ana',
  discriminator: '0001',
  birthDate: '',
  avatarUrl: null,
  role: 'STUDENT',
  hasPassword: true,
})

describe('EmailVerificationBanner', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
  })

  it('não aparece para quem não tem pendência', () => {
    const auth = useAuthStore()
    auth.user = user(false)
    const wrapper = mount(EmailVerificationBanner)
    expect(wrapper.find('[data-testid="email-verification-banner"]').exists()).toBe(false)
  })

  it('avisa o que está bloqueado e mostra o e-mail da conta', () => {
    const auth = useAuthStore()
    auth.user = user(true)
    const wrapper = mount(EmailVerificationBanner)
    const text = wrapper.get('[data-testid="email-verification-banner"]').text()
    expect(text).toContain('Confirme seu e-mail')
    expect(text).toContain('tutor de IA')
    expect(text).toContain('ana@exemplo.com')
  })

  it('reenvia o e-mail e segura o botão durante o intervalo', async () => {
    const auth = useAuthStore()
    auth.user = user(true)
    const resend = vi
      .spyOn(auth, 'resendEmailVerification')
      .mockResolvedValue({ ok: true, message: 'Enviamos um novo link.' })
    const wrapper = mount(EmailVerificationBanner)

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(resend).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('Enviamos um novo link.')
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    expect(wrapper.get('button').text()).toContain('Reenviar em 60 s')

    vi.advanceTimersByTime(61_000)
    await flushPromises()
    expect(wrapper.get('button').attributes('disabled')).toBeUndefined()
  })

  it('mostra o erro do servidor sem iniciar o intervalo', async () => {
    const auth = useAuthStore()
    auth.user = user(true)
    vi.spyOn(auth, 'resendEmailVerification').mockResolvedValue({
      ok: false,
      message: 'O envio de e-mails não está configurado.',
    })
    const wrapper = mount(EmailVerificationBanner)
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('não está configurado')
    expect(wrapper.get('button').attributes('disabled')).toBeUndefined()
  })
})
