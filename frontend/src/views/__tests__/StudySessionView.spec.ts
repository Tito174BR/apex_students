import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const apiMock = vi.hoisted(() => ({
  getCurrentStudySession: vi.fn<() => Promise<unknown>>(),
  getStudyObjectives: vi.fn<() => Promise<unknown>>(),
  getSessionActivities: vi.fn<(sessionId: string) => Promise<unknown>>(),
  getStudyProgress: vi.fn<() => Promise<unknown>>(),
  recordStudyAttempt: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}))

vi.mock('@/lib/api', () => ({ api: apiMock }))

import StudySessionView from '../StudySessionView.vue'

const session = {
  id: 'session-1',
  objectiveId: 'objective-1',
  status: 'ACTIVE',
  startedAt: '2026-11-30T12:00:00.000Z',
  endedAt: null,
  lastActivityAt: null,
  version: 1,
}

async function mountView() {
  const wrapper = mount(StudySessionView, {
    global: { stubs: { RouterLink: RouterLinkStub, ReasoningCoach: true } },
  })
  await flushPromises()
  return wrapper
}

describe('StudySessionView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    apiMock.getCurrentStudySession.mockResolvedValue(null)
    apiMock.getStudyObjectives.mockResolvedValue([])
    apiMock.getSessionActivities.mockResolvedValue([])
    apiMock.getStudyProgress.mockResolvedValue([])
  })

  it('leva ao onboarding quando o aluno não tem objetivo', async () => {
    const wrapper = await mountView()

    const targets = wrapper.findAllComponents(RouterLinkStub).map((link) => link.props('to'))
    expect(targets).toContain('/comecar')
  })

  it('mostra a sessão pelo nome do objetivo, sem campos de UUID ou JSON', async () => {
    apiMock.getCurrentStudySession.mockResolvedValue(session)
    apiMock.getStudyObjectives.mockResolvedValue([
      { id: 'objective-1', name: 'ENEM 2027', targetDate: null, priority: 1 },
    ])

    const wrapper = await mountView()

    expect(wrapper.text()).toContain('ENEM 2027')
    expect(wrapper.text()).not.toMatch(/UUID|JSON/)
    expect(wrapper.find('textarea').exists()).toBe(false)
  })

  it('registra o acerto de uma atividade com nota máxima', async () => {
    apiMock.getCurrentStudySession.mockResolvedValue(session)
    apiMock.getSessionActivities.mockResolvedValue([
      {
        id: 'activity-1',
        conceptId: null,
        type: 'PRACTICE',
        sequence: 1,
        policy: 'KAIRYA_STUDY_V1',
        reason: 'Praticar frações',
        confidence: 0.7,
        payload: {},
        completedAt: null,
      },
    ])
    apiMock.recordStudyAttempt.mockResolvedValue({ id: 'attempt-1' })

    const wrapper = await mountView()
    const button = wrapper.findAll('button').find((item) => item.text().includes('Acertei'))
    await button!.trigger('click')
    await flushPromises()

    expect(apiMock.recordStudyAttempt).toHaveBeenCalledWith('session-1', 'activity-1', {
      answer: { result: 'correct' },
      correct: true,
      score: 1,
    })
    expect(wrapper.text()).toContain('Resultado registrado: Acertei')
  })
})
