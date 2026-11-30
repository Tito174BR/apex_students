import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import LearnTools from '../LearnTools.vue'

const props = { fullscreen: false, focus: false, canFullscreen: true }

describe('LearnTools', () => {
  it('tela cheia e modo foco emitem os eventos e dizem o estado para leitores de tela', async () => {
    const wrapper = mount(LearnTools, { props })
    const fullscreen = wrapper.get('[data-testid=learn-fullscreen]')
    const focus = wrapper.get('[data-testid=learn-focus]')
    expect(fullscreen.attributes('aria-label')).toBe('Tela cheia')
    expect(focus.attributes('aria-label')).toBe('Modo foco')
    await fullscreen.trigger('click')
    await focus.trigger('click')
    expect(wrapper.emitted('toggle-fullscreen')).toHaveLength(1)
    expect(wrapper.emitted('toggle-focus')).toHaveLength(1)

    await wrapper.setProps({ fullscreen: true, focus: true })
    expect(fullscreen.attributes('aria-pressed')).toBe('true')
    expect(fullscreen.attributes('aria-label')).toBe('Sair da tela cheia')
    expect(focus.attributes('aria-label')).toBe('Sair do modo foco')
  })

  it('sem suporte a tela cheia no navegador, só o olho aparece', () => {
    const wrapper = mount(LearnTools, { props: { ...props, canFullscreen: false } })
    expect(wrapper.find('[data-testid=learn-fullscreen]').exists()).toBe(false)
    expect(wrapper.find('[data-testid=learn-focus]').exists()).toBe(true)
  })
})
