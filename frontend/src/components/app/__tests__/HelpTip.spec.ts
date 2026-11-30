import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import HelpTip from '../HelpTip.vue'

const mountTip = () =>
  mount(HelpTip, {
    props: { label: 'Ajuda', testid: 'dica' },
    slots: { default: '<p>Texto da ajuda</p>' },
    attachTo: document.body,
  })

describe('HelpTip', () => {
  it('abre ao passar o cursor e ao focar com o teclado, e fecha ao sair', async () => {
    const wrapper = mountTip()
    const toggle = wrapper.get('[data-testid=dica-toggle]')
    expect(wrapper.find('[data-testid=dica]').exists()).toBe(false)

    await wrapper.trigger('mouseenter')
    const tip = wrapper.get('[data-testid=dica]')
    expect(tip.attributes('role')).toBe('tooltip')
    expect(toggle.attributes('aria-describedby')).toBe(tip.attributes('id'))
    expect(tip.text()).toContain('Texto da ajuda')
    await wrapper.trigger('mouseleave')
    expect(wrapper.find('[data-testid=dica]').exists()).toBe(false)

    await toggle.trigger('focusin')
    expect(wrapper.find('[data-testid=dica]').exists()).toBe(true)
    await toggle.trigger('focusout')
    expect(wrapper.find('[data-testid=dica]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('Esc fecha só a ajuda e não chega ao que está em volta; tocar fora também fecha', async () => {
    const outer: string[] = []
    const host = document.createElement('div')
    host.addEventListener('keydown', (event) => outer.push(event.key))
    document.body.appendChild(host)
    const wrapper = mount(HelpTip, {
      props: { label: 'Ajuda', testid: 'dica' },
      slots: { default: 'x' },
      attachTo: host,
    })
    await wrapper.get('[data-testid=dica-toggle]').trigger('click')
    expect(wrapper.find('[data-testid=dica]').exists()).toBe(true)
    await wrapper.get('[data-testid=dica-toggle]').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('[data-testid=dica]').exists()).toBe(false)
    expect(outer).toEqual([])

    await wrapper.get('[data-testid=dica-toggle]').trigger('click')
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid=dica]').exists()).toBe(false)
    wrapper.unmount()
    host.remove()
  })
})
