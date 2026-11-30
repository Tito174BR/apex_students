import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'

const mocks = vi.hoisted(() => ({
  sendFeedback: vi.fn<(input: unknown) => Promise<{ ok: true; id: string }>>(),
}))
vi.mock('@/lib/api', () => ({
  api: mocks,
  ApiError: class ApiError extends Error {
    constructor(
      public readonly status: number,
      public readonly code: string | undefined,
      message: string,
    ) {
      super(message)
    }
  },
}))

import { ApiError } from '@/lib/api'
import FeedbackModal from '../FeedbackModal.vue'
import { useUiStore } from '@/stores/ui'

async function open() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/flashcards', component: { template: '<div />' } }],
  })
  await router.push('/flashcards')
  await router.isReady()
  const ui = useUiStore()
  const wrapper = mount(FeedbackModal, { global: { plugins: [router] } })
  ui.openFeedback()
  await flushPromises()
  return { wrapper, ui }
}

describe('FeedbackModal', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('fica fechada até alguém abrir', () => {
    const wrapper = mount(FeedbackModal, {
      global: { plugins: [createRouter({ history: createMemoryHistory(), routes: [] })] },
    })
    expect(wrapper.find('[data-testid="feedback-modal"]').exists()).toBe(false)
  })

  it('Esc fecha de qualquer ponto e o modal não depende de Tailwind (classes próprias)', async () => {
    const { wrapper, ui } = await open()
    expect(wrapper.find('.fb-panel').exists()).toBe(true)
    expect(wrapper.html()).not.toMatch(/class="[^"]*\b(rounded-3xl|bg-surface|fixed)\b/)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(ui.feedbackOpen).toBe(false)
    expect(wrapper.find('[data-testid="feedback-modal"]').exists()).toBe(false)
  })

  it('só deixa enviar com texto suficiente', async () => {
    const { wrapper } = await open()
    const submit = wrapper.get('button[type="submit"]')
    expect(submit.attributes('disabled')).toBeDefined()
    await wrapper.get('textarea').setValue('oi')
    expect(submit.attributes('disabled')).toBeDefined()
    await wrapper.get('textarea').setValue('A tela travou ao enviar')
    expect(submit.attributes('disabled')).toBeUndefined()
  })

  it('envia o tipo escolhido, o texto e a página onde a pessoa estava', async () => {
    mocks.sendFeedback.mockResolvedValue({ ok: true, id: 'f1' })
    const { wrapper } = await open()
    await wrapper
      .findAll('label.fb-type')
      .find((label) => label.text().includes('Algo quebrou'))!
      .get('input')
      .setValue(true)
    await wrapper.get('textarea').setValue('A tela travou ao enviar')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(mocks.sendFeedback).toHaveBeenCalledWith({
      category: 'bug',
      message: 'A tela travou ao enviar',
      page: '/flashcards',
    })
    expect(wrapper.get('[data-testid="feedback-done"]').text()).toBe('Obrigado!')
  })

  it('mostra o erro do servidor sem perder o texto', async () => {
    mocks.sendFeedback.mockRejectedValue(new ApiError(429, undefined, 'Muitas tentativas.'))
    const { wrapper } = await open()
    await wrapper.get('textarea').setValue('Mensagem de teste')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[data-testid="feedback-error"]').text()).toBe('Muitas tentativas.')
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('Mensagem de teste')
  })

  it('erro de servidor não vaza detalhe', async () => {
    mocks.sendFeedback.mockRejectedValue(new ApiError(500, undefined, 'stack interna'))
    const { wrapper } = await open()
    await wrapper.get('textarea').setValue('Mensagem de teste')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[data-testid="feedback-error"]').text()).toContain('Tente de novo')
  })

  it('cancelar fecha a janela', async () => {
    const { wrapper, ui } = await open()
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Cancelar')!
      .trigger('click')
    expect(ui.feedbackOpen).toBe(false)
  })
})
