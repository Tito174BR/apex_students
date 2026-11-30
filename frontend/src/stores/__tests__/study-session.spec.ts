import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useStudySessionStore } from '../study-session'

const apiMock = vi.hoisted(() => ({
  getCurrentStudySession: vi.fn<() => Promise<unknown>>(),
  getStudyObjectives: vi.fn<() => Promise<unknown>>(),
  getSessionActivities: vi.fn<(sessionId: string) => Promise<unknown>>(),
  getStudyProgress: vi.fn<() => Promise<unknown>>(),
  startStudySession: vi.fn<(objectiveId: string) => Promise<unknown>>(),
  saveSessionCheckpoint:
    vi.fn<(sessionId: string, state: Record<string, unknown>) => Promise<unknown>>(),
}))

vi.mock('@/lib/api', () => ({ api: apiMock }))

describe('useStudySessionStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    apiMock.startStudySession.mockResolvedValue({ id: 'session-1', status: 'ACTIVE' })
    apiMock.getSessionActivities.mockResolvedValue([])
    apiMock.getStudyProgress.mockResolvedValue([])
  })

  it('starts and keeps the persisted session', async () => {
    const store = useStudySessionStore()

    await expect(store.start('objective-1')).resolves.toMatchObject({
      id: 'session-1',
    })
    expect(store.current?.id).toBe('session-1')
    expect(apiMock.startStudySession).toHaveBeenCalledWith('objective-1')
  })

  it('reloads the activities of the current session', async () => {
    apiMock.getCurrentStudySession.mockResolvedValue({ id: 'session-1', status: 'ACTIVE' })
    apiMock.getSessionActivities.mockResolvedValue([{ id: 'activity-1' }])
    const store = useStudySessionStore()

    await store.loadCurrent()

    expect(apiMock.getSessionActivities).toHaveBeenCalledWith('session-1')
    expect(store.activities).toEqual([{ id: 'activity-1' }])
  })

  it('does not checkpoint without an active session', async () => {
    const store = useStudySessionStore()

    await expect(store.checkpoint({ step: 1 })).resolves.toBeNull()
    expect(apiMock.saveSessionCheckpoint).not.toHaveBeenCalled()
  })
})
