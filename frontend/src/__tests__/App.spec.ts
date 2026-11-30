import { describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import App from '../App.vue'

// F5 numa tela interna: enquanto a sessão é restaurada o layout público não pode aparecer.
describe('App — primeira renderização', () => {
  it('só mostra o layout depois que o router resolve a primeira rota', async () => {
    let release!: () => void
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<i />' } }],
    })
    router.beforeEach(() => new Promise<void>((resolve) => (release = resolve)))
    void router.push('/')
    const wrapper = mount(App, {
      global: {
        plugins: [createPinia(), router],
        stubs: {
          PublicLayout: { template: '<div data-testid="public" />' },
          CookieConsentBanner: true,
          LegalDocumentModal: true,
          FeedbackModal: true,
          ConfirmDialog: true,
          VLibrasWidget: true,
        },
      },
    })
    await flushPromises()
    expect(wrapper.find('[data-testid=public]').exists()).toBe(false)
    release()
    await flushPromises()
    expect(wrapper.find('[data-testid=public]').exists()).toBe(true)
  })
})
