import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  push: vi.fn<(path: string) => void>(),
  logout: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: { logout: mocks.logout },
}))

import ClosedBetaLocked from '../ClosedBetaLocked.vue'
import { useAuthStore, type AuthUser } from '@/stores/auth'

const user: AuthUser = {
  id: 'u',
  name: 'Ana Souza',
  email: 'a@a.com',
  emailVerified: true,
  emailVerificationPending: false,
  closedBeta: null,
  closedBetaLocked: false,
  username: 'ana',
  discriminator: '0001',
  birthDate: '',
  avatarUrl: null,
  role: 'STUDENT',
  hasPassword: true,
}

describe('portão do closed beta no app (BR-BETA-006)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('sair encerra a sessão e volta para o início', async () => {
    useAuthStore().user = { ...user, closedBetaLocked: true }
    const wrapper = mount(ClosedBetaLocked)
    expect(wrapper.text()).toContain('fechado para convidados')
    await wrapper.find('[data-testid="closed-beta-locked-logout"]').trigger('click')
    expect(useAuthStore().user).toBeNull()
    expect(mocks.logout).toHaveBeenCalledTimes(1)
    expect(mocks.push).toHaveBeenCalledWith('/')
  })
})
