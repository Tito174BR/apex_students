import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TutorMath from '../TutorMath.vue'

describe('TutorMath', () => {
  it('renders fractions and accessible MathML with KaTeX', () => {
    const wrapper = mount(TutorMath, {
      props: { formula: String.raw`X = \frac{140}{5}` },
    })

    expect(wrapper.find('.katex').exists()).toBe(true)
    expect(wrapper.find('.katex-mathml math').exists()).toBe(true)
    expect(wrapper.find('.mfrac').exists()).toBe(true)
  })

  it('renders multiline calculation steps with alignment', () => {
    const wrapper = mount(TutorMath, {
      props: { formula: String.raw`5X = 20 \times 7 \\ 5X = 140 \\ X = 28` },
    })

    expect(wrapper.find('.katex').text()).toContain('5X=20×7')
    expect(wrapper.find('.katex').text()).toContain('X=28')
  })
})
