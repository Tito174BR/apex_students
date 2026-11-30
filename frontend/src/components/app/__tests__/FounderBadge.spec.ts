import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FounderBadge from '../FounderBadge.vue'

describe('FounderBadge', () => {
  it('mostra "Fundador" com o ícone de medalha', () => {
    const wrapper = mount(FounderBadge)
    expect(wrapper.text()).toContain('Fundador')
    expect(wrapper.find('i.bi-award-fill').exists()).toBe(true)
  })
})
