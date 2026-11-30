import type { HeartsStatus } from '@/lib/api'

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

export interface TutorTurn {
  role: 'user' | 'assistant'
  content: string
}

export interface TutorContext {
  topic: string
  discipline: string
}

export interface TutorChatRequest {
  message: string
  history?: TutorTurn[]
  context?: TutorContext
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
  /** Programa com conteúdo ainda incompleto (BR-CONTENT-011). */
  partial?: boolean
}

export interface SubjectTopics {
  id: string
  label: string
  topics: CatalogOption[]
}

export type CourseLevel = 'tecnico' | 'superior'

// Assunto de início do plano (POST /onboarding/starter-topics).
export interface StarterTopic {
  id: string
  topic: string
  discipline: string
  disciplineId: string
  /** Aposta do programa, não confirmada no edital (BR-CONTENT-012). */
  possible?: boolean
}

export interface CurriculumUnit {
  disciplineId: string
  discipline: string
  topics: StarterTopic[]
}

export interface Curriculum {
  units: CurriculumUnit[]
  excluded: { disciplineId: string; discipline: string }[]
}

export interface StarterTopicsRequest {
  goal: string
  courseId?: string | null
  subjects?: string[]
  subjectTopics?: Record<string, string[]>
  excludedDisciplineIds?: string[]
  /** Foco do objetivo (curso, concurso ou prova). */
  focusId?: string | null
}

// --- Aprendizagem (backend: core/study/session-plan.ts e topic-progress.ts) ---
export type SessionStepKind =
  | 'RECALL'
  | 'GUIDED_STUDY'
  | 'THEORY'
  | 'EXAMPLES'
  | 'BREAK'
  | 'QUESTIONS'
  | 'CORRECTION'
  | 'ERROR_LOG'
  | 'SPACED_REVIEW'

export interface SessionTopicRef {
  id: string
  topic: string
  discipline: string
}

export interface SessionStep {
  id: string
  kind: SessionStepKind
  title: string
  description: string
  minMinutes: number
  maxMinutes: number
  topic: SessionTopicRef
}

export interface SessionPlan {
  steps: SessionStep[]
  minMinutes: number
  maxMinutes: number
}

export type PersistedStudySessionStatus =
  'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ABANDONED' | 'ARCHIVED'

export interface PersistedStudySession {
  id: string
  topicId: string
  studentObjectiveId: string
  status: PersistedStudySessionStatus
  startedAt: string
  endedAt: string | null
  lastActivityAt: string
  version: number
  planSnapshot: Record<string, unknown>
  state: Record<string, unknown>
  elapsedSeconds: number
  correctAnswers: number
  totalQuestions: number
  guessedAnswers: number
  checkpointSequence: number | null
}

export interface SessionPlanRequest {
  topic: SessionTopicRef
  completedSessions: number
  dueReviews: number
  interleaveWith?: SessionTopicRef[]
  /** Entrada da primeira sessão, vinda do diagnóstico (backend P3; ignorada depois da 1ª). */
  entry?: EntryPoint
  /** Conceitos em `gaps` do diagnóstico (backend P3). */
  focusConcepts?: string[]
}

export type TopicStatus = 'NOT_STARTED' | 'LEARNING' | 'REVIEWING' | 'MASTERED'
export type Confidence = 1 | 2 | 3 | 4

export interface TopicProgress {
  topicId: string
  status: TopicStatus
  mastery: number
  sessions: number
  reviewStage: number
  lastStudiedAt: string | null
  nextReviewAt: string | null
}

export interface SessionOutcome {
  topicId: string
  completedAt: string
  correct: number
  total: number
  /** Acertos no chute (0 ≤ guessed ≤ correct) — backend P10; ignorado até existir. */
  guessed: number
  confidence: Confidence
}

export type AssistKind = 'THEORY' | 'EXAMPLES' | 'QUESTIONS' | 'FLASHCARDS'

// --- Trilha (backend: core/study/learning-path.ts) ---------------------------
export type PathNodeState =
  'MASTERED' | 'REVIEW_DUE' | 'IN_PROGRESS' | 'STUDIED' | 'NEXT' | 'UPCOMING'

export interface PathNode {
  topicId: string
  topic: string
  state: PathNodeState
  mastery: number
  reviewStage: number
  nextReviewAt: string | null
  /** Probabilidade de acerto na próxima sessão, 0–1 (BR-STUDY-013). */
  predictedAccuracy: number
}

export interface PathUnit {
  disciplineId: string
  discipline: string
  nodes: PathNode[]
  studied: number
}

export interface LearningPath {
  units: PathUnit[]
  total: number
  studied: number
  mastered: number
  dueReviews: number
  nextTopicId: string | null
  /** Versão do modelo ativo ou `baseline-mastery`. */
  predictionModel: string
  /** Ritmo até o prazo do plano (BR-STUDY-019); `null` antes da 1ª sessão. */
  pace?: { weeksLeft: number; onTrack: boolean | null } | null
}

// --- Progresso (backend: core/study/progress-summary.ts) ---------------------
export interface SessionRecord {
  topicId: string
  disciplineId: string
  discipline: string
  completedAt: string
  minutes: number
  correct: number
  total: number
  /** Acertos no chute (registros antigos não têm). */
  guessed?: number
}

export interface DailyActivity {
  date: string
  minutes: number
  sessions: number
}

export interface DisciplineMastery {
  disciplineId: string
  discipline: string
  mastery: number
  topics: number
}

export interface ProgressSummary {
  totalMinutes: number
  sessions: number
  questions: number
  accuracy: number | null
  currentStreak: number
  bestStreak: number
  activeDays: number
  daily: DailyActivity[]
  byDiscipline: DisciplineMastery[]
  statusCounts: Record<TopicStatus, number>
}

// --- Perfil público (backend: core/social/public-profile.ts e achievements.ts) ---
export type ProfileVisibility = 'public' | 'followers' | 'private'
export type ProfileCover = 'theme' | 'night' | 'paper' | 'bold'

export interface ProfileLink {
  label: string
  url: string
}

export interface PublicProfile {
  headline: string
  bio: string
  links: ProfileLink[]
  visibility: ProfileVisibility
  cover: ProfileCover
}

export type ProfileField = keyof PublicProfile

export type ProfileValidation =
  | { ok: true; profile: PublicProfile }
  | { ok: false; errors: Partial<Record<ProfileField, string>> }

/** Ranking do perfil (core/social/rank.ts): elo estilo LoL calculado pelo domínio. */
export type RankTier =
  | 'IRON'
  | 'BRONZE'
  | 'SILVER'
  | 'GOLD'
  | 'PLATINUM'
  | 'EMERALD'
  | 'DIAMOND'
  | 'MASTER'
  | 'GRANDMASTER'
  | 'CHALLENGER'

export interface RankLadder {
  steps: { tier: RankTier; division: UserRank['division']; label: string; floor: number }[]
  pointsPerMastery: number
  overduePenalty: number
  maxOverduePenalty: number
}

export interface UserRank {
  tier: RankTier
  division: 'IV' | 'III' | 'II' | 'I' | null
  label: string
  points: number
  floor: number
  nextAt: number | null
  nextLabel: string | null
  progress: number
}

export interface AchievementStats {
  sessions: number
  totalMinutes: number
  bestStreak: number
  masteredTopics: number
  questions: number
  errorsLogged: number
}

export interface Achievement {
  id: string
  label: string
  description: string
  icon: string
  target: number
  current: number
  progress: number
  unlocked: boolean
}

// --- Objetivos (backend: core/study/objectives.ts) -----------------------------
export interface ObjectiveRef {
  goal: string
  focusId: string | null
}

export type ObjectiveValidation =
  | { ok: true }
  | {
      ok: false
      reason: 'LIMIT_REACHED' | 'DUPLICATE' | 'FOCUS_REQUIRED' | 'UNKNOWN_FOCUS'
      message: string
    }

export type SubscriptionPlan = 'free' | 'pro' | 'apex'

// --- Conteúdos em comum (backend: core/study/shared-topics.ts) -----------------
export interface SharedTopic {
  topicId: string
  topic: string
  discipline: string
  objectiveIds: string[]
}

export interface SharedTopicsResponse {
  shared: SharedTopic[]
  pairs: { objectiveIds: [string, string]; count: number }[]
}

// --- Diagnóstico inicial (contrato do backend: BACKEND_PENDENCIAS §7, P1–P2b) ---
export type DiagnosticOutcome = 'CORRECT' | 'WRONG' | 'DONT_KNOW'
export type QuestionDifficulty = 1 | 2 | 3
export type EntryPoint = 'FOUNDATIONS' | 'PARTIAL' | 'ADVANCED'
export type QuestionSource = 'CLASSROOM_BANK' | 'REAL_EXAM' | 'AI_GROUNDED' | 'AI_UNREVIEWED'
export type OptionKey = 'A' | 'B' | 'C' | 'D'

export interface ConceptRef {
  /** Id do catálogo; ausente no modo degradado (sem conceitos no catálogo). */
  id?: string
  name: string
}

export interface DiagnosticQuestion {
  id: string
  source: QuestionSource
  prompt: string
  options: { key: OptionKey; text: string }[]
  correctKey: OptionKey
  difficulty: QuestionDifficulty
  concept?: ConceptRef
  explanation: string
}

export interface DiagnosticQuestionsResponse {
  questions: DiagnosticQuestion[]
  hearts?: HeartsStatus
}

export interface DiagnosticAnswer {
  difficulty: QuestionDifficulty
  outcome: DiagnosticOutcome
  /** "Chutei" — só com CORRECT ou WRONG. */
  guessed: boolean
  source: QuestionSource
  concept?: ConceptRef
}

export type DiagnosticInput =
  { kind: 'NEVER_SEEN' } | { kind: 'ANSWERED'; answers: DiagnosticAnswer[] }

export type GapReason = 'WRONG' | 'DONT_KNOW' | 'GUESSED'

export interface Placement {
  entry: EntryPoint
  /** 0..1 — NÃO é mastery. */
  priorKnowledge: number
  evidence: 'DEMONSTRATED' | 'DECLARED'
  reliability: 'LOW' | 'NORMAL'
  gaps: { concept: ConceptRef; reason: GapReason }[]
  known: ConceptRef[]
  reason: string
}

// --- Recomendações por assunto (backend: core/content/recommendations.ts, BR-RECO-001) ---------
export type RecommendationKind = 'VIDEO' | 'INSTAGRAM' | 'BOOK' | 'PAGE'

export interface Recommendation {
  id: string
  kind: RecommendationKind
  url: string
  title: string
}

export interface CommunityLink {
  kind: RecommendationKind
  url: string
  postId: string
  author: { id: string; name: string } | null
  usefulCount: number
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
