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
  AuthContext,
  ReasoningAnalysis,
  ReasoningContextRequest,
  SocraticLadder,
  SessionCheckpoint,
  SessionStatus,
  StudyAttempt,
  SessionActivity,
  StudyObjective,
  StudyProgress,
  StudySession,
  StoredMisconception,
  Plan,
  PlanUsage,
  SocialProfile,
  SocialPost,
  SocialGroup,
} from '@/types/api'

const API_BASE_URL = '/api/v1'

export const api = {
  getContext: () => request<SystemContext>('/system/context'),
  getNextStudyActivity: (signals: StudySignals) =>
    request<StudyDecision>('/study/next-activity', {
      method: 'POST',
      body: JSON.stringify(signals),
    }),
  startStudySession: (objectiveId: string) =>
    request<StudySession>('/sessions', {
      method: 'POST',
      body: JSON.stringify({ objectiveId }),
    }),
  getCurrentStudySession: () => request<StudySession | null>('/sessions/current'),
  getStudyObjectives: () => request<StudyObjective[]>('/sessions/objectives'),
  getStudyProgress: () => request<StudyProgress[]>('/sessions/progress'),
  getSessionActivities: (sessionId: string) =>
    request<SessionActivity[]>(`/sessions/${sessionId}/activities`),
  createSessionActivity: (
    sessionId: string,
    input: {
      conceptId?: string
      type: string
      policy: string
      reason: string
      confidence?: number
      payload?: Record<string, unknown>
    },
  ) =>
    request<SessionActivity>(`/sessions/${sessionId}/activities`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  generateNextActivity: (sessionId: string, signals?: StudySignals, conceptId?: string) =>
    request<{ activity: SessionActivity; decision: StudyDecision }>(
      `/sessions/${sessionId}/next-activity`,
      {
        method: 'POST',
        body: JSON.stringify(signals ? { ...signals, conceptId } : {}),
      },
    ),
  queueNextActivity: (sessionId: string) =>
    request<{ jobId: string; sessionId: string }>(`/sessions/${sessionId}/next-activity/async`, {
      method: 'POST',
    }),
  saveSessionCheckpoint: (sessionId: string, state: Record<string, unknown>) =>
    request<SessionCheckpoint>(`/sessions/${sessionId}/checkpoint`, {
      method: 'POST',
      body: JSON.stringify({ state }),
    }),
  recordStudyAttempt: (
    sessionId: string,
    activityId: string,
    input: {
      answer: Record<string, unknown>
      correct?: boolean
      score: number
      latencyMs?: number
      hintCount?: number
    },
  ) =>
    request<StudyAttempt>(`/sessions/${sessionId}/attempts/${activityId}`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  transitionStudySession: (sessionId: string, to: SessionStatus) =>
    request<StudySession>(`/sessions/${sessionId}/transition`, {
      method: 'POST',
      body: JSON.stringify({ to }),
    }),
  recordStudyDecision: (sessionId: string, signals: StudySignals) =>
    request<{ id: string; decision: StudyDecision }>('/study/decisions', {
      method: 'POST',
      body: JSON.stringify({ sessionId, ...signals }),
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
  analyzeReasoning: (input: ReasoningContextRequest) =>
    request<ReasoningAnalysis>('/learning/reasoning/analyze', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  getSocraticLadder: (input: ReasoningContextRequest) =>
    request<SocraticLadder>('/learning/reasoning/socratic', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  confirmMisconception: (input: { conceptId: string; description: string; confidence: number }) =>
    request<StoredMisconception>('/study/misconceptions', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateMisconceptionStatus: (id: string, status: 'WEAKENING' | 'RESOLVED') =>
    request<StoredMisconception>(`/study/misconceptions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  getExamTargets: (goal: string) =>
    request<{ items: CatalogOption[] }>(
      `/onboarding/exam-targets?goal=${encodeURIComponent(goal)}`,
    ),
  getCourses: (level: CourseLevel) =>
    request<{ items: CatalogOption[] }>(`/onboarding/courses?level=${encodeURIComponent(level)}`),
  getConcursoGrades: () => request<{ items: CatalogOption[] }>('/onboarding/concurso-grades'),
  getEnemSubjects: () => request<{ items: SubjectTopics[] }>('/onboarding/enem-subjects'),
  getPlans: () => request<{ items: Plan[] }>('/plans'),
  getMyPlan: () => request<Plan>('/users/me/plan'),
  getMyAiUsage: () => request<PlanUsage>('/users/me/ai-usage'),
  getSocialProfile: (username: string) =>
    request<SocialProfile>(`/social/profiles/${encodeURIComponent(username)}`),
  getSocialProfilePosts: (username: string) =>
    request<SocialPost[]>(`/social/profiles/${encodeURIComponent(username)}/posts`),
  getSocialFeed: () => request<SocialPost[]>('/social/feed'),
  getSocialGroups: () => request<SocialGroup[]>('/social/groups'),
  getSocialGroupPosts: (slug: string) =>
    request<SocialPost[]>(`/social/groups/${encodeURIComponent(slug)}/posts`),
  verifyCaptcha: (token: string) =>
    request<{ success: boolean }>('/auth/captcha/verify', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  loginWithGoogle: (credential: string) =>
    request<AuthContext & { emailVerified: boolean; pictureUrl?: string }>('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    }),
  login: (payload: { email: string; password: string; captchaToken?: string }) =>
    request<AuthContext>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getSession: () => request<AuthContext>('/auth/session'),
  register: (payload: { name: string; email: string; password: string; captchaToken?: string }) =>
    request<AuthContext>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateProfile: (payload: { name: string; preferences: Record<string, unknown> }) =>
    request<{ displayName: string; preferences: Record<string, unknown> }>('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  logout: () => request<void>('/auth/session', { method: 'DELETE' }),
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  })

  if (!response.ok) {
    throw new Error(`API request failed with status ${response.status}`)
  }

  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}
