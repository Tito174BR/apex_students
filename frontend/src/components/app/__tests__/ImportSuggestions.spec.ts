import { beforeEach, describe, expect, it, vi } from 'vitest'

const confirmMock = vi.hoisted(() => vi.fn<(...a: unknown[]) => Promise<boolean>>())
vi.mock('@/composables/useConfirm', () => ({ confirmAction: confirmMock }))
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  listContentImports: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  suggestContentImport: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  withdrawContentImportSuggestion: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  eraseContentImport: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}))
vi.mock('@/lib/api', async () => ({
  api: mocks,
  ApiError: (await vi.importActual<typeof import('@/lib/api')>('@/lib/api')).ApiError,
}))

import ImportSuggestions from '../ImportSuggestions.vue'

const item = (over: Record<string, unknown> = {}) => ({
  id: 'i1',
  kind: 'pdf',
  status: 'ANALISADA',
  failureReason: null,
  headings: 2,
  matched: [],
  unmatched: ['Química orgânica'],
  addedTopics: 0,
  suggestedAt: null,
  createdAt: '2026-11-09T12:00:00Z',
  titles: ['Funções', 'Química orgânica'],
  ...over,
})

beforeEach(() => vi.clearAllMocks())

describe('ImportSuggestions (BR-IMPORT-006)', () => {
  it('só aparece com importação lida e com títulos', async () => {
    mocks.listContentImports.mockResolvedValue({
      items: [item({ status: 'FALHOU' }), item({ id: 'i2', titles: [] })],
    })
    const wrapper = mount(ImportSuggestions)
    await flushPromises()
    expect(wrapper.find('[data-testid=import-suggestions]').exists()).toBe(false)
  })

  it('mostra os títulos exatos e só envia com o consentimento marcado', async () => {
    mocks.listContentImports.mockResolvedValue({ items: [item()] })
    mocks.suggestContentImport.mockResolvedValue({
      ...item(),
      suggestedAt: '2026-11-09T13:00:00Z',
    })
    const wrapper = mount(ImportSuggestions)
    await flushPromises()

    await wrapper.get('[data-testid=import-suggest]').trigger('click')
    const consent = wrapper.get('[data-testid=import-consent]')
    expect(consent.text()).toContain('Funções')
    expect(consent.text()).toContain('sem o seu nome e sem o arquivo')
    expect(wrapper.get('[data-testid=import-send]').attributes('disabled')).toBeDefined()

    await wrapper.get('[data-testid=import-consent-check]').setValue(true)
    await wrapper.get('[data-testid=import-send]').trigger('click')
    await flushPromises()
    expect(mocks.suggestContentImport).toHaveBeenCalledWith('i1')
    expect(wrapper.text()).toContain('Sugerido à equipe em')
    expect(wrapper.find('[data-testid=import-consent]').exists()).toBe(false)
  })

  it('mostra a mensagem do servidor quando a conta já chegou ao teto', async () => {
    const { ApiError } = await import('@/lib/api')
    mocks.listContentImports.mockResolvedValue({ items: [item()] })
    mocks.suggestContentImport.mockRejectedValue(
      new ApiError(409, 'IMPORT_SUGGESTION_LIMIT', 'Você já sugeriu 5 arquivos.'),
    )
    const wrapper = mount(ImportSuggestions)
    await flushPromises()
    await wrapper.get('[data-testid=import-suggest]').trigger('click')
    await wrapper.get('[data-testid=import-consent-check]').setValue(true)
    await wrapper.get('[data-testid=import-send]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toContain('Você já sugeriu 5 arquivos.')
    expect(wrapper.find('[data-testid=import-suggestions]').exists()).toBe(true)
  })

  it('retira a sugestão', async () => {
    mocks.listContentImports.mockResolvedValue({
      items: [item({ suggestedAt: '2026-11-09T13:00:00Z' })],
    })
    mocks.withdrawContentImportSuggestion.mockResolvedValue(undefined)
    const wrapper = mount(ImportSuggestions)
    await flushPromises()
    await wrapper.get('[data-testid=import-withdraw]').trigger('click')
    await flushPromises()
    expect(mocks.withdrawContentImportSuggestion).toHaveBeenCalledWith('i1')
    expect(wrapper.find('[data-testid=import-suggest]').exists()).toBe(true)
  })

  it('apaga a importação depois de confirmar e a tira da lista', async () => {
    mocks.listContentImports.mockResolvedValue({ items: [item()] })
    mocks.eraseContentImport.mockResolvedValue(undefined)
    const wrapper = mount(ImportSuggestions)
    await flushPromises()

    confirmMock.mockResolvedValue(false)
    await wrapper.get('[data-testid=import-erase]').trigger('click')
    expect(mocks.eraseContentImport).not.toHaveBeenCalled()

    confirmMock.mockResolvedValue(true)
    await wrapper.get('[data-testid=import-erase]').trigger('click')
    await flushPromises()
    expect(mocks.eraseContentImport).toHaveBeenCalledWith('i1')
    expect(wrapper.find('[data-testid=import-item]').exists()).toBe(false)
  })
})
