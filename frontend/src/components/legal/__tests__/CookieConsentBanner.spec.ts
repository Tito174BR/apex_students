import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import CookieConsentBanner from '../CookieConsentBanner.vue'
import { useConsentStore } from '@/stores/consent'

function createMemoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    clear: () => data.clear(),
    key: (index) => Array.from(data.keys())[index] ?? null,
    get length() {
      return data.size
    },
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.stubGlobal('localStorage', createMemoryStorage())
})

describe('CookieConsentBanner', () => {
  it('na primeira visita é um aviso de que usar o sistema é concordar, sem pedir aceite', () => {
    const wrapper = mount(CookieConsentBanner)
    expect(wrapper.get('[data-testid=cookie-notice]').text()).toContain(
      'Ao usar o Apex Student, você concorda',
    )
    expect(wrapper.text()).not.toContain('Aceitar todos')
    expect(wrapper.text()).not.toContain('Só essenciais')
    expect(wrapper.findAll('button.cookie-button')).toHaveLength(1)
    // Botão único ocupa a linha toda, não metade de uma grade de dois.
    expect(wrapper.get('.cookie-actions').classes()).toContain('single')
  })

  it('"Entendi" registra a ciência e some', async () => {
    const consent = useConsentStore()
    const wrapper = mount(CookieConsentBanner)
    await wrapper.get('[data-testid=cookie-ack]').trigger('click')
    expect(consent.choice).toBe('all')
    expect(consent.needsDecision).toBe(false)
    expect(wrapper.find('[data-testid=cookie-ack]').exists()).toBe(false)
  })

  it('reaberto pelas Configurações ainda permite restringir para só essenciais', async () => {
    const consent = useConsentStore()
    consent.decide('all')
    consent.preferencesOpen = true
    const wrapper = mount(CookieConsentBanner)
    expect(wrapper.find('[data-testid=cookie-notice]').exists()).toBe(false)
    const buttons = wrapper.findAll('button.cookie-button')
    expect(buttons.map((b) => b.text())).toEqual(['Só essenciais', 'Aceitar todos'])
    await buttons[0]!.trigger('click')
    expect(consent.choice).toBe('essential')
  })
})
