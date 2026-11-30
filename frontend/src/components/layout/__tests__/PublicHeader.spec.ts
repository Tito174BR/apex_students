import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import PublicHeader from '../PublicHeader.vue'
import { useUiStore } from '@/stores/ui'

describe('PublicHeader', () => {
  it('tem um atalho de feedback que abre o modal, também nas páginas públicas', async () => {
    setActivePinia(createPinia())
    const router = createRouter({ history: createMemoryHistory(), routes: [] })
    const wrapper = mount(PublicHeader, { global: { plugins: [router] } })
    const button = wrapper.get('[data-testid=header-feedback]')
    expect(button.attributes('aria-label')).toBe('Enviar feedback')
    await button.trigger('click')
    expect(useUiStore().feedbackOpen).toBe(true)
  })

  it('o alto contraste fica ao lado do tema claro/escuro e liga e desliga com aria-pressed', async () => {
    setActivePinia(createPinia())
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })
    const router = createRouter({ history: createMemoryHistory(), routes: [] })
    const wrapper = mount(PublicHeader, { global: { plugins: [router] } })
    const contrast = wrapper.get('[data-testid=contrast-toggle]')
    const buttons = wrapper.findAll('button.theme-toggle').map((b) => b.attributes('aria-label'))
    expect(buttons.indexOf('Ativar alto contraste')).toBe(buttons.indexOf('Usar tema claro') - 1)
    expect(contrast.attributes('aria-pressed')).toBe('false')
    await contrast.trigger('click')
    expect(contrast.attributes('aria-pressed')).toBe('true')
    expect(document.documentElement.dataset.contrast).toBe('high')
    await contrast.trigger('click')
    expect(document.documentElement.dataset.contrast).toBeUndefined()
  })
})
