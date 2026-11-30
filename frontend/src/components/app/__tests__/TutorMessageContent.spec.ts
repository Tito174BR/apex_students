import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TutorMessageContent from '../TutorMessageContent.vue'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('TutorMessageContent', () => {
  it('renders a polished fenced code block with its language', () => {
    const wrapper = mount(TutorMessageContent, {
      props: { content: '```typescript\nconst answer = 42\n```' },
    })

    expect(wrapper.find('.tutor-code').exists()).toBe(true)
    expect(wrapper.find('.tutor-code header').text()).toContain('TypeScript')
    expect(wrapper.find('.tutor-code code').text()).toBe('const answer = 42')
    expect(wrapper.find('.tutor-code pre').classes()).toContain('font-mono')
  })

  it('copies code and confirms the action without exposing markup', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn<(value: string) => Promise<void>>().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const wrapper = mount(TutorMessageContent, {
      props: { content: '```ts\nconst safe = true\n```' },
    })

    await wrapper.get('button[aria-label="Copiar código"]').trigger('click')
    await Promise.resolve()

    expect(writeText).toHaveBeenCalledWith('const safe = true')
    expect(wrapper.get('button').text()).toContain('Copiado')
  })
})
