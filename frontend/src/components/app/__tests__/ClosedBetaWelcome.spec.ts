import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  closedBetaWelcomeSeen: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
}))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: { closedBetaWelcomeSeen: mocks.closedBetaWelcomeSeen },
}))

import ClosedBetaWelcome from '../ClosedBetaWelcome.vue'
import { useAuthStore, type AuthUser } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const user = (closedBeta: AuthUser['closedBeta']): AuthUser => ({
  id: 'u',
  name: 'Ana Souza',
  email: 'a@a.com',
  emailVerified: true,
  emailVerificationPending: false,
  closedBeta,
  username: 'ana',
  discriminator: '0001',
  birthDate: '',
  avatarUrl: null,
  role: 'STUDENT',
  hasPassword: true,
})

describe('ClosedBetaWelcome', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('só aparece para quem está no closed beta e ainda não viu', () => {
    useAuthStore().user = user(null)
    expect(mount(ClosedBetaWelcome).find('[data-testid="closed-beta-welcome"]').exists()).toBe(
      false,
    )
    useAuthStore().user = user({ showWelcome: false, plan: 'pro' })
    expect(mount(ClosedBetaWelcome).find('[data-testid="closed-beta-welcome"]').exists()).toBe(
      false,
    )
  })

  it('cita o plano que o servidor mandou para o grupo', () => {
    const auth = useAuthStore()
    auth.user = user({ showWelcome: true, plan: 'pro' })
    expect(mount(ClosedBetaWelcome).text()).toContain('o plano Pro é seu')
    auth.user = user({ showWelcome: true, plan: 'apex' })
    expect(mount(ClosedBetaWelcome).text()).toContain('o plano Apex é seu')
  })

  it('fecha, avisa o servidor e pode abrir o feedback', async () => {
    useAuthStore().user = user({ showWelcome: true, plan: 'pro' })
    const wrapper = mount(ClosedBetaWelcome)
    expect(wrapper.text()).toContain('Ana, você está no grupo que testa antes')
    await wrapper.find('[data-testid="closed-beta-feedback"]').trigger('click')
    expect(wrapper.find('[data-testid="closed-beta-welcome"]').exists()).toBe(false)
    expect(mocks.closedBetaWelcomeSeen).toHaveBeenCalledTimes(1)
    expect(useUiStore().feedbackOpen).toBe(true)
  })
})
