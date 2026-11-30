import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'

const mocks = vi.hoisted(() => ({
  betaWelcomeSeen: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
}))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: { betaWelcomeSeen: mocks.betaWelcomeSeen },
}))

import BetaWelcomeModal from '../BetaWelcomeModal.vue'
import BetaBadge from '../BetaBadge.vue'
import { useAuthStore, type AuthUser } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const user = (beta: AuthUser['beta']): AuthUser => ({
  id: 'u',
  name: 'Ana',
  email: 'a@a.com',
  emailVerified: true,
  emailVerificationPending: false,
  beta,
  username: 'ana',
  discriminator: '0001',
  birthDate: '',
  avatarUrl: null,
  role: 'STUDENT',
  hasPassword: true,
})

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/planos', component: { template: '<div />' } }],
})

describe('BetaWelcomeModal', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('não aparece para quem não está no beta', () => {
    useAuthStore().user = user(null)
    const wrapper = mount(BetaWelcomeModal, { global: { plugins: [router] } })
    expect(wrapper.find('[data-testid="beta-welcome"]').exists()).toBe(false)
  })

  it('aparece na primeira vez, com o plano do beta e a data final', () => {
    useAuthStore().user = user({
      active: true,
      expiresAt: '2027-01-22T12:00:00.000Z',
      showWelcome: true,
      plan: 'pro',
    })
    const wrapper = mount(BetaWelcomeModal, { global: { plugins: [router] } })
    expect(wrapper.get('[data-testid="beta-welcome"]').text()).toContain('Pro por 90 dias')
    expect(wrapper.get('[data-testid="beta-until"]').text()).toContain('janeiro de 2027')
  })

  it('no celular o texto rola e os botões ficam fora da rolagem, sempre à vista', () => {
    useAuthStore().user = user({
      active: true,
      expiresAt: '2027-01-22T12:00:00.000Z',
      showWelcome: true,
      plan: 'pro',
    })
    const wrapper = mount(BetaWelcomeModal, { global: { plugins: [router] } })
    const card = wrapper.get('[data-testid="beta-welcome"] > div')
    expect(card.classes().some((c) => c.startsWith('max-h-[calc(100dvh'))).toBe(true)
    const scroll = card.get('.overflow-y-auto')
    const start = card.findAll('button').find((b) => b.text() === 'Começar a estudar')!
    expect(scroll.element.contains(start.element)).toBe(false)
  })

  it('o plano e os benefícios vêm do que o servidor mandou, não de texto fixo', () => {
    const auth = useAuthStore()
    auth.user = user({
      active: true,
      expiresAt: '2027-01-22T12:00:00.000Z',
      showWelcome: true,
      plan: 'apex',
    })
    const text = mount(BetaWelcomeModal, { global: { plugins: [router] } })
      .get('[data-testid="beta-welcome"]')
      .text()
    expect(text).toContain('Apex por 90 dias')
    expect(text).toContain('600 mil tokens')
    auth.user = user({
      active: true,
      expiresAt: '2027-01-22T12:00:00.000Z',
      showWelcome: true,
      plan: 'pro',
    })
    const pro = mount(BetaWelcomeModal, { global: { plugins: [router] } })
      .get('[data-testid="beta-welcome"]')
      .text()
    expect(pro).toContain('300 mil tokens')
    expect(pro).not.toContain('600 mil tokens')
  })

  it('tem atalho para a política de privacidade', async () => {
    const auth = useAuthStore()
    auth.user = user({
      active: true,
      expiresAt: '2027-01-22T12:00:00.000Z',
      showWelcome: true,
      plan: 'pro',
    })
    const wrapper = mount(BetaWelcomeModal, { global: { plugins: [router] } })
    await wrapper.get('[data-testid="beta-privacy-link"]').trigger('click')
    expect(useUiStore().legalDocument).toBe('privacy')
  })

  it('ao fechar avisa o servidor e não volta', async () => {
    const auth = useAuthStore()
    auth.user = user({
      active: true,
      expiresAt: '2027-01-22T12:00:00.000Z',
      showWelcome: true,
      plan: 'pro',
    })
    const wrapper = mount(BetaWelcomeModal, { global: { plugins: [router] } })
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Começar a estudar')!
      .trigger('click')
    expect(mocks.betaWelcomeSeen).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="beta-welcome"]').exists()).toBe(false)
    expect(auth.betaWelcomePending).toBe(false)
  })

  it('quem já viu a boas-vindas não a vê de novo, mas mantém o selo', () => {
    const auth = useAuthStore()
    auth.user = user({
      active: true,
      expiresAt: '2027-01-22T12:00:00.000Z',
      showWelcome: false,
      plan: 'pro',
    })
    const wrapper = mount(BetaWelcomeModal, { global: { plugins: [router] } })
    expect(wrapper.find('[data-testid="beta-welcome"]').exists()).toBe(false)
    expect(auth.isBetaTester).toBe(true)
  })

  it('o selo continua mesmo depois que o Apex do beta vence', () => {
    const auth = useAuthStore()
    auth.user = user({
      active: false,
      expiresAt: '2027-01-22T12:00:00.000Z',
      showWelcome: false,
      plan: 'pro',
    })
    expect(auth.isBetaTester).toBe(true)
    expect(auth.betaActive).toBe(false)
    expect(mount(BetaBadge).text()).toContain('Beta')
  })
})
