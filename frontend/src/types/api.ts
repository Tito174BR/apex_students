export interface SystemContext {
  product: string
  architecture: 'modular-monolith'
  apiVersion: 'v1'
  capabilities: string[]
}

export interface AuthContext {
  user: { id: string; email: string; name: string }
  needsOnboarding: boolean
}

export interface StudySignals {
  mastery: number
  retention: number
  prerequisiteMastery: number
  misconceptionCount: number
  reviewDue: boolean
}

export type StudyActivity =
  'LEARN' | 'PRACTICE' | 'REVIEW' | 'REMEDIATE' | 'PREREQUISITE_REVIEW' | 'ASSESS' | 'ADVANCE'

export interface StudyDecision {
  activity: StudyActivity
  reason: string
  policy: 'KAIRYA_STUDY_V1'
  confidence: number
}

export type SessionStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ABANDONED' | 'ARCHIVED'

export interface StudySession {
  id: string
  objectiveId: string
  status: SessionStatus
  startedAt: string
  endedAt: string | null
  lastActivityAt: string
  version: number
}

export interface StudyObjective {
  id: string
  name: string
  targetDate: string | null
  priority: number
}

export interface StudyProgress {
  conceptId: string
  conceptName: string
  topicName: string
  mastery: number
  retention: number
  confidence: number
  evidenceCount: number
  nextReviewAt: string | null
}

export interface SessionActivity {
  id: string
  conceptId: string | null
  type: string
  sequence: number
  policy: string
  reason: string
  confidence: number | null
  payload: Record<string, unknown>
  completedAt: string | null
}

export interface SessionCheckpoint {
  id: string
  sequence: number
  state: Record<string, unknown>
  createdAt: string
}

export interface ConceptState {
  conceptId: string
  mastery: number
  retention: number
  confidence: number
  evidenceCount: number
  nextReviewAt: string
}

export interface StudyAttempt {
  id: string
  conceptState: ConceptState
}

export type RetentionScenario = 'NO_ACTION' | 'QUICK_REVIEW' | 'PRACTICE'

export interface RetentionForecastInput {
  mastery: number
  retention: number
  daysUntilGoal: number
}

export interface RetentionForecast {
  projections: Array<{
    scenario: RetentionScenario
    points: Array<{ day: number; retention: number }>
  }>
  recommendedScenario: RetentionScenario
  policy: 'KAIRYA_RETENTION_V1'
}

export interface TutorChatRequest {
  message: string
  temperature?: number
  maxOutputTokens?: number
}

export interface TutorChatResponse {
  model: string
  content: string
  finishReason: string
  usage: {
    promptTokens: number
    completionTokens: number
    totalTokens: number
  }
}

export interface ReasoningContextRequest {
  question: string
  studentReasoning: string
  givenAnswer?: string
  correctAnswer?: string
}

export interface ReasoningAnalysis {
  hypothesis: string
  followUpQuestion: string
  confidence: number
}

export interface SocraticLadder {
  openingQuestion: string
  hints: [string, string, string]
  directAnswer: string
}

export type MisconceptionStatus = 'CONFIRMED' | 'WEAKENING' | 'RESOLVED'

export interface StoredMisconception {
  id: string
  conceptId: string
  description: string
  status: MisconceptionStatus
  evidenceCount: number
  confidence: number
  createdAt: string
  updatedAt: string
}

export interface CatalogOption {
  id: string
  label: string
  group?: string
}

export interface PlanFeature {
  icon: string
  label: string
}

export interface Plan {
  code: 'FREE' | 'PRO' | 'APEX'
  name: string
  priceCents: number
  priceSuffix: string | null
  description: string
  featured: boolean
  monthlyAiTokens: number
  dailyQuestions: number
  maxActiveObjectives: number
  features: PlanFeature[]
}

export interface PlanUsage {
  planCode: Plan['code']
  dailyQuestions: number
  monthlyAiTokens: number
  questionsToday: number
  tokensThisMonth: number
}

export interface SocialProfile {
  username: string
  name: string
  bio: string
  visibility: 'PUBLIC' | 'PRIVATE'
}

export interface SocialPost {
  id: string
  username: string
  name: string
  body: string
  createdAt: string
  groupSlug: string | null
}

export interface SocialGroup {
  id: string
  slug: string
  name: string
  description: string
  visibility: 'PUBLIC' | 'PRIVATE'
  memberCount: number
}

export interface SubjectTopics {
  id: string
  label: string
  topics: CatalogOption[]
}

export type CourseLevel = 'tecnico' | 'superior'
