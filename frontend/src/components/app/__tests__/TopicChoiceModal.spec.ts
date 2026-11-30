import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  getTopicChoices: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  chooseTopics: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}))
vi.mock('@/lib/api', () => ({ api: mocks }))

import TopicChoiceModal from '../TopicChoiceModal.vue'

const topic = (id: string, selected: boolean) => ({
  id,
  topic: `Assunto ${id}`,
  disciplineId: 'mat',
  discipline: 'Matemática',
  unitOrder: 0,
  topicOrder: 0,
  selected,
})

describe('TopicChoiceModal', () => {
  it('carrega a escolha atual e salva só os assuntos marcados', async () => {
    mocks.getTopicChoices.mockResolvedValue({
      studentObjectiveId: 'o',
      topics: [topic('a', true), topic('b', false)],
    })
    mocks.chooseTopics.mockResolvedValue({ studentObjectiveId: 'o', topics: [] })
    const wrapper = mount(TopicChoiceModal, {
      props: { open: true, objectiveId: 'o' },
      attachTo: document.body,
    })
    await flushPromises()

    const boxes = document.querySelectorAll<HTMLInputElement>('input[type=checkbox]')
    expect([...boxes].map((b) => b.checked)).toEqual([true, false])
    boxes[0]!.click()
    boxes[1]!.click()
    document.querySelector<HTMLButtonElement>('footer button')!.click()
    await flushPromises()

    expect(mocks.chooseTopics).toHaveBeenCalledWith(['b'], 'o')
    expect(wrapper.emitted('saved')).toHaveLength(1)
    wrapper.unmount()
  })
})
