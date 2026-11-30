import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  getLearningAssist: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: { getLearningAssist: mocks.getLearningAssist },
}))

import AssistCard from '../AssistCard.vue'
import { ApiError } from '@/lib/api'

const props = { topic: 'Crase', discipline: 'Português' }

describe('AssistCard', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    mocks.getLearningAssist.mockReset()
  })

  it('enquanto um cartão gera, os outros esperam (a API aceita uma chamada de IA por vez)', async () => {
    let finish: (value: unknown) => void = () => undefined
    mocks.getLearningAssist.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const theory = mount(AssistCard, { props: { ...props, kind: 'THEORY' } })
    const examples = mount(AssistCard, { props: { ...props, kind: 'EXAMPLES' } })

    await theory.get('button').trigger('click')
    expect(examples.get('button').attributes('disabled')).toBeDefined()

    finish({ content: 'texto' })
    await flushPromises()
    expect(examples.get('button').attributes('disabled')).toBeUndefined()
  })

  it('429 por outra geração em andamento mostra um aviso próprio, sem o texto de limite', async () => {
    mocks.getLearningAssist.mockRejectedValue(
      new ApiError(429, 'AI_CALL_IN_PROGRESS', 'Aguarde a resposta anterior terminar'),
    )
    const card = mount(AssistCard, { props: { ...props, kind: 'THEORY' } })

    await card.get('button').trigger('click')
    await flushPromises()

    expect(card.text()).toContain('Já há uma resposta do tutor sendo gerada')
    expect(card.text()).not.toContain('plano Pro')
  })

  it('questões com código: o código vira bloco, as alternativas ficam legíveis e o gabarito só aparece depois', async () => {
    mocks.getLearningAssist.mockResolvedValue({
      content: [
        '### Questão 1',
        'Qual comando lista os pods?',
        '```bash',
        'kubectl get pods',
        '```',
        'A) kubectl list',
        'B) kubectl get pods',
        '',
        '### Questão 2',
        'E os deployments?',
        '```bash',
        'kubectl get deployments',
        'A) kubectl show',
        'B) kubectl get deployments',
        '',
        'Gabarito:',
        '1. B porque lista pods.',
      ].join('\n'),
      hearts: { hearts: 3 },
    })
    const card = mount(AssistCard, { props: { ...props, kind: 'QUESTIONS' } })
    await card.get('button').trigger('click')
    await flushPromises()

    const body = card.get('[data-testid=assist-body]')
    expect(body.findAll('section.tutor-code')).toHaveLength(2)
    expect(body.text()).toContain('kubectl list')
    expect(body.text()).toContain('E os deployments?')
    expect(body.text()).not.toContain('```')
    expect(body.text()).not.toContain('Gabarito')
    expect(card.find('[data-testid=assist-answers]').exists()).toBe(false)
    await card
      .findAll('button')
      .find((b) => b.text().includes('Mostrar gabarito'))!
      .trigger('click')
    expect(card.get('[data-testid=assist-answers]').text()).toContain('B porque lista pods.')
  })
})
