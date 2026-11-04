import type {
  StudyDecision,
  StudySignals,
  SystemContext,
  TutorChatRequest,
  TutorChatResponse,
} from '@/types/api'

const API_BASE_URL = '/api/v1'

export const api = {
  getContext: () => request<SystemContext>('/system/context'),
  getNextStudyActivity: (signals: StudySignals) =>
    request<StudyDecision>('/study/next-activity', {
      method: 'POST',
      body: JSON.stringify(signals),
    }),
  sendTutorMessage: (input: TutorChatRequest) =>
    request<TutorChatResponse>('/tutor/chat', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  })

  if (!response.ok) {
    throw new Error(`API request failed with status ${response.status}`)
  }

  return (await response.json()) as T
}
