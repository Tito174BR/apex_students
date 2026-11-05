export interface SystemContext {
  product: string
  architecture: 'modular-monolith'
  apiVersion: 'v1'
  capabilities: string[]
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

export interface CatalogOption {
  id: string
  label: string
  group?: string
}

export interface SubjectTopics {
  id: string
  label: string
  topics: CatalogOption[]
}

export type CourseLevel = 'tecnico' | 'superior'
