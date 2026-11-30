import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import SettingsModal from '../SettingsModal.vue'
import { useUiStore } from '@/stores/ui'

// Metodologias (BR-STUDY-014): as três valem juntas; as configurações só explicam, não deixam escolher.
describe('SettingsModal — metodologias de estudo', () => {
  async function openPersonalization() {
    const pinia = createPinia()
    setActivePinia(pinia)
    useUiStore().settingsOpen = true
    const wrapper = mount(SettingsModal, {
      global: { plugins: [pinia], stubs: { Teleport: true, RouterLink: true } },
      attachTo: document.body,
    })
    await flushPromises()
    const tab = wrapper.findAll('[role=tab]').find((t) => t.text().includes('Personalização'))
    await tab!.trigger('click')
    return wrapper
  }

  it('mostra as três como ativas, com explicação, e sem opção de escolher', async () => {
    const wrapper = await openPersonalization()
    const list = wrapper.get('[data-testid=settings-methods]')
    for (const id of ['active-recall', 'pomodoro', 'interleaved-practice']) {
      const item = list.get(`[data-testid=settings-method-${id}]`)
      expect(item.text().toLowerCase()).toContain('ativa')
      expect(item.find('input[type=radio]').exists()).toBe(false)
      expect(item.find('button[aria-label^="Saiba mais"]').exists()).toBe(true)
    }
    expect(list.findAll('li')).toHaveLength(3)
    wrapper.unmount()
  })

  it('o "?" abre o popover com mais detalhes', async () => {
    const wrapper = await openPersonalization()
    const toggle = wrapper.get('[data-testid=settings-method-help-pomodoro-toggle]')
    expect(wrapper.find('[data-testid=settings-method-help-pomodoro]').exists()).toBe(false)
    await toggle.trigger('focusin')
    const pop = wrapper.get('[data-testid=settings-method-help-pomodoro]')
    expect(pop.text()).toContain('25 minutos')
    wrapper.unmount()
    vi.restoreAllMocks()
  })

  // O layout só monta o modal na 1ª abertura (carregado sob demanda): ao montar já aberto ele
  // precisa rodar a mesma preparação de quando abria depois (aba pedida, Esc fecha).
  it('montado já aberto, abre na aba pedida e o Esc fecha', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const ui = useUiStore()
    ui.settingsTab = 'seguranca'
    ui.settingsOpen = true
    const wrapper = mount(SettingsModal, {
      global: { plugins: [pinia], stubs: { Teleport: true, RouterLink: true } },
      attachTo: document.body,
    })
    await flushPromises()
    const selected = wrapper
      .findAll('[role=tab]')
      .find((t) => t.attributes('aria-selected') === 'true')
    expect(selected!.text()).toContain('Segurança')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(ui.settingsOpen).toBe(false)
    wrapper.unmount()
  })

  it('o alto contraste tem o seu interruptor junto do tema da interface', async () => {
    const wrapper = await openPersonalization()
    const toggle = wrapper.get('[data-testid=settings-contrast]')
    expect((toggle.element as HTMLInputElement).checked).toBe(false)
    await toggle.setValue(true)
    expect(document.documentElement.dataset.contrast).toBe('high')
    await toggle.setValue(false)
    expect(document.documentElement.dataset.contrast).toBeUndefined()
    wrapper.unmount()
  })
})
