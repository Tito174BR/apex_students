import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  analyzeReasoning: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  getSocraticLadder: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  confirmMisconception: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateMisconceptionStatus: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}))

vi.mock('@/lib/api', () => ({ api: mocks }))

import ReasoningCoach from '../ReasoningCoach.vue'

async function preparedWrapper() {
  const wrapper = mount(ReasoningCoach, {
    props: { conceptId: '00000000-0000-4000-8000-000000000003' },
  })
  await wrapper.get('#reasoning-question').setValue('Quanto é 1/2 + 1/3?')
  await wrapper.get('#student-reasoning').setValue('Somei os números de cima e os de baixo.')
  return wrapper
}

describe('ReasoningCoach', () => {
  it('persists the hypothesis only after explicit confirmation', async () => {
    mocks.analyzeReasoning.mockResolvedValue({
      hypothesis: 'Soma numeradores e denominadores diretamente.',
      followUpQuestion: 'O que precisa ser igual antes de somar frações?',
      confidence: 0.8,
    })
    mocks.confirmMisconception.mockResolvedValue({
      id: '00000000-0000-4000-8000-000000000004',
      conceptId: '00000000-0000-4000-8000-000000000003',
      description: 'Soma numeradores e denominadores diretamente.',
      status: 'CONFIRMED',
      evidenceCount: 1,
      confidence: 0.8,
      createdAt: '2026-11-20T10:00:00.000Z',
      updatedAt: '2026-11-20T10:00:00.000Z',
    })
    const wrapper = await preparedWrapper()

    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Analisar meu raciocínio')!
      .trigger('click')
    expect(mocks.confirmMisconception).not.toHaveBeenCalled()
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Faz sentido para mim')!
      .trigger('click')

    expect(mocks.confirmMisconception).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('Confirmada por você')
  })

  it('reveals three hints before the direct answer', async () => {
    mocks.getSocraticLadder.mockResolvedValue({
      openingQuestion: 'O que representa o denominador?',
      hints: ['Lembre das partes.', 'Ache um denominador comum.', 'Compare pedaços diferentes.'],
      directAnswer: '3/6 + 2/6 = 5/6.',
    })
    const wrapper = await preparedWrapper()
    const next = () =>
      wrapper
        .findAll('button')
        .find((button) =>
          ['Quero uma pergunta guia', 'Próxima pista', 'Ver resposta direta'].includes(
            button.text(),
          ),
        )!

    await next().trigger('click')
    expect(wrapper.text()).toContain('O que representa o denominador?')
    expect(wrapper.text()).not.toContain('Pista 1')
    await next().trigger('click')
    expect(wrapper.text()).toContain('Pista 1')
    expect(wrapper.text()).not.toContain('Pista 2')
    await next().trigger('click')
    await next().trigger('click')
    expect(wrapper.text()).toContain('Pista 3')
    expect(wrapper.text()).not.toContain('Resposta direta:')
    await next().trigger('click')
    expect(wrapper.text()).toContain('Resposta direta:')
  })
})
