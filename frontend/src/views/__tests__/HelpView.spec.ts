import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import HelpView from '../HelpView.vue'
import { SUPPORT_EMAIL } from '@/lib/legal'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

function open() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
  })
  return mount(HelpView, { global: { plugins: [router] } })
}

describe('HelpView', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('mostra o e-mail de suporte como link e o prazo de resposta', () => {
    const wrapper = open()
    expect(wrapper.get('[data-testid="support-email"]').attributes('href')).toContain(
      `mailto:${SUPPORT_EMAIL}`,
    )
    expect(wrapper.get('[data-testid="response-note"]').text()).toContain('15 dias')
  })

  it('sem login não oferece o feedback do app; logado abre a janela', async () => {
    expect(open().find('[data-testid="open-feedback"]').exists()).toBe(false)
    const auth = useAuthStore()
    auth.user = { id: 'u1' } as never
    auth.accessToken = 'token'
    const wrapper = open()
    await wrapper.get('[data-testid="open-feedback"]').trigger('click')
    expect(useUiStore().feedbackOpen).toBe(true)
  })

  it('a busca filtra as perguntas e avisa quando nada serve', async () => {
    const wrapper = open()
    expect(wrapper.find('[data-testid="faq-coracoes"]').exists()).toBe(true)
    await wrapper.get('[data-testid="faq-search"]').setValue('corações')
    expect(wrapper.find('[data-testid="faq-coracoes"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="faq-excluir-conta"]').exists()).toBe(false)
    await wrapper.get('[data-testid="faq-search"]').setValue('qwertyuiop')
    expect(wrapper.get('[data-testid="faq-empty"]').text()).toContain('qwertyuiop')
  })

  it('os documentos legais abrem pelo botão', async () => {
    const wrapper = open()
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Privacidade e LGPD')!
      .trigger('click')
    expect(useUiStore().legalDocument).toBe('privacy')
  })
})
