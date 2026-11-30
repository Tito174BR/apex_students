import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  getCurrentTerms: vi.fn<() => Promise<unknown>>(),
  acceptTerms: vi.fn<() => Promise<unknown>>(),
}))
vi.mock('@/lib/api', () => ({ api: mocks }))

import TermsUpdateBanner from '../TermsUpdateBanner.vue'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const current = {
  version: 'terms-2',
  body: '## x\n\ny',
  summary: 'Passamos a compartilhar o conteúdo gerado entre contas.',
  publishedAt: 'x',
}

function mountBanner(accepted: string | null) {
  const auth = useAuthStore()
  auth.user = { termsVersion: accepted } as never
  const wrapper = mount(TermsUpdateBanner)
  return { wrapper, auth }
}

describe('TermsUpdateBanner (BR-TERMS-001)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('avisa quem não aceitou a versão vigente, com o resumo do que mudou', async () => {
    mocks.getCurrentTerms.mockResolvedValue({ current })
    const { wrapper } = mountBanner('terms-1')
    await flushPromises()
    const banner = wrapper.get('[data-testid=terms-update-banner]')
    expect(banner.text()).toContain('Passamos a compartilhar o conteúdo gerado entre contas.')
  })

  it('não aparece para quem já aceitou, nem sem termos publicados', async () => {
    mocks.getCurrentTerms.mockResolvedValue({ current })
    expect(mountBanner('terms-2').wrapper.find('[data-testid=terms-update-banner]').exists()).toBe(
      false,
    )
    mocks.getCurrentTerms.mockResolvedValue({ current: null })
    const { wrapper } = mountBanner(null)
    await flushPromises()
    expect(wrapper.find('[data-testid=terms-update-banner]').exists()).toBe(false)
  })

  it('"Estou de acordo" grava no servidor e some; "Ler os termos" abre o documento', async () => {
    mocks.getCurrentTerms.mockResolvedValue({ current })
    mocks.acceptTerms.mockResolvedValue({ ok: true, version: 'terms-2' })
    const { wrapper, auth } = mountBanner('terms-1')
    await flushPromises()
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Ler os termos')!
      .trigger('click')
    expect(useUiStore().legalDocument).toBe('terms')
    await wrapper.get('[data-testid=terms-accept]').trigger('click')
    await flushPromises()
    expect(mocks.acceptTerms).toHaveBeenCalledOnce()
    expect(auth.user!.termsVersion).toBe('terms-2')
    expect(wrapper.find('[data-testid=terms-update-banner]').exists()).toBe(false)
  })

  it('falha ao registrar mostra erro e mantém o aviso', async () => {
    mocks.getCurrentTerms.mockResolvedValue({ current })
    mocks.acceptTerms.mockRejectedValue(new Error('x'))
    const { wrapper } = mountBanner('terms-1')
    await flushPromises()
    await wrapper.get('[data-testid=terms-accept]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toContain('Não foi possível registrar')
    expect(wrapper.find('[data-testid=terms-update-banner]').exists()).toBe(true)
  })
})
