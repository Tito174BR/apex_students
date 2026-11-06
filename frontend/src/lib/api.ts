import type {
  CatalogOption,
  CourseLevel,
  RetentionForecast,
  RetentionForecastInput,
  StudyDecision,
  StudySignals,
  SubjectTopics,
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
  getRetentionForecast: (input: RetentionForecastInput) =>
    request<RetentionForecast>('/study/retention-forecast', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  sendTutorMessage: (input: TutorChatRequest) =>
    request<TutorChatResponse>('/tutor/chat', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  getExamTargets: (goal: string) =>
    request<{ items: CatalogOption[] }>(
      `/onboarding/exam-targets?goal=${encodeURIComponent(goal)}`,
    ),
  getCourses: (level: CourseLevel) =>
    request<{ items: CatalogOption[] }>(`/onboarding/courses?level=${encodeURIComponent(level)}`),
  getConcursoGrades: () => request<{ items: CatalogOption[] }>('/onboarding/concurso-grades'),
  getEnemSubjects: () => request<{ items: SubjectTopics[] }>('/onboarding/enem-subjects'),
  verifyCaptcha: (token: string) =>
    request<{ success: boolean }>('/auth/captcha/verify', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  loginWithGoogle: (credential: string) =>
    request<{ email: string; emailVerified: boolean; name?: string; pictureUrl?: string }>(
      '/auth/google',
      { method: 'POST', body: JSON.stringify({ credential }) },
    ),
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
