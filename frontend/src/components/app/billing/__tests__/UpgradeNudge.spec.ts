import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { UPGRADE_ERROR_REASONS } from '@/lib/upgradeCopy'
import UpgradeNudge from '../UpgradeNudge.vue'

function setPlan(plan: 'free' | 'pro' | 'apex') {
  useAuthStore().user = { plan } as never
}

describe('UpgradeNudge', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('no plano gratuito mostra o anúncio e abre o modal ao clicar', async () => {
    setPlan('free')
    const wrapper = mount(UpgradeNudge, { props: { reason: 'personal-contents' } })
    expect(wrapper.text()).toContain('3 conteúdos completamente personalizados')
    await wrapper.get('button').trigger('click')
    expect(useUiStore().upgradeReason).toBe('personal-contents')
  })

  it('some para quem já tem o plano que resolve', () => {
    setPlan('apex')
    expect(
      mount(UpgradeNudge, { props: { reason: 'personal-contents' } })
        .find('[data-testid=upgrade-nudge]')
        .exists(),
    ).toBe(false)
    setPlan('pro')
    expect(
      mount(UpgradeNudge, { props: { reason: 'hearts' } })
        .find('[data-testid=upgrade-nudge]')
        .exists(),
    ).toBe(false)
  })

  it('os códigos de limite da API mapeiam para um anúncio', () => {
    expect(UPGRADE_ERROR_REASONS.AI_HEARTS_EMPTY).toBe('hearts')
    expect(UPGRADE_ERROR_REASONS.AI_QUOTA_EXCEEDED).toBe('ai-quota')
  })
})
