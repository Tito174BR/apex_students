import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import DiagnosticFlow from '../DiagnosticFlow.vue'
import { ApiError } from '@/lib/api'
import { useLearningStore } from '@/stores/learning'

describe('DiagnosticFlow', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('outra geração de IA em andamento: explica o motivo em vez de falhar calado', async () => {
    const learning = useLearningStore()
    vi.spyOn(learning, 'loadDiagnosticQuestions').mockRejectedValue(
      new ApiError(429, 'AI_CALL_IN_PROGRESS', 'Aguarde a resposta anterior terminar'),
    )
    const flow = mount(DiagnosticFlow, { props: { topicId: 't1', topic: 'Crase' } })

    await flow.get('button.primary-button').trigger('click')
    await flushPromises()

    expect(flow.get('[role=alert]').text()).toContain('Espere terminar')
  })
})
