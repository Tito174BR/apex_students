import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const { getStudyTime } = vi.hoisted(() => ({
  getStudyTime: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}))
vi.mock('@/lib/api', () => ({ api: { getStudyTime } }))

import StudyTimeCard from '../StudyTimeCard.vue'

beforeEach(() => getStudyTime.mockReset())

describe('StudyTimeCard (BR-STUDY-011)', () => {
  it('mostra o uso e o que resta', async () => {
    getStudyTime.mockResolvedValue({
      limitSeconds: 5400,
      usedSeconds: 1800,
      remainingSeconds: 3600,
      blocked: false,
      rechargeAt: null,
    })
    const wrapper = mount(StudyTimeCard)
    await flushPromises()
    expect(wrapper.text()).toContain('30 min de 1h30')
    expect(wrapper.text()).toContain('Restam 1h')
    expect(wrapper.get('[role=progressbar]').attributes('aria-valuenow')).toBe('33')
  })

  it('esgotado avisa a recarga; ADMIN sem limite', async () => {
    getStudyTime.mockResolvedValue({
      limitSeconds: 5400,
      usedSeconds: 5400,
      remainingSeconds: 0,
      blocked: true,
      rechargeAt: null,
    })
    let wrapper = mount(StudyTimeCard)
    await flushPromises()
    expect(wrapper.text()).toContain('Tempo esgotado')
    getStudyTime.mockResolvedValue({
      limitSeconds: null,
      usedSeconds: 99,
      remainingSeconds: null,
      blocked: false,
      rechargeAt: null,
    })
    wrapper = mount(StudyTimeCard)
    await flushPromises()
    expect(wrapper.text()).toContain('sem limite')
    expect(wrapper.find('[role=progressbar]').exists()).toBe(false)
  })
})
