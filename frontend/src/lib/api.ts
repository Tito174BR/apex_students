import type {
  CommunityLink,
  Recommendation,
  Achievement,
  AchievementStats,
  UserRank,
  RankLadder,
  AssistKind,
  Confidence,
  TopicStatus,
  ConceptRef,
  DiagnosticInput,
  DiagnosticQuestionsResponse,
  Placement,
  CatalogOption,
  CourseLevel,
  Curriculum,
  LearningPath,
  ObjectiveRef,
  ObjectiveValidation,
  SharedTopicsResponse,
  ProfileValidation,
  PublicProfile,
  ProgressSummary,
  ReasoningAnalysis,
  ReasoningContextRequest,
  RetentionForecast,
  RetentionForecastInput,
  SocraticLadder,
  StoredMisconception,
  SessionRecord,
  SessionTopicRef,
  StarterTopic,
  SubscriptionPlan,
  StarterTopicsRequest,
  StudyDecision,
  StudySignals,
  SubjectTopics,
  SessionOutcome,
  SessionPlan,
  SessionPlanRequest,
  PersistedStudySession,
  PersistedStudySessionStatus,
  SystemContext,
  TopicProgress,
  TutorChatRequest,
  TutorChatResponse,
} from '@/types/api'
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser'

const API_BASE_URL = '/api/v1'

export interface ApiAuthUser {
  id: string
  email: string
  emailVerified: boolean
  /** Programa beta: entrou, qual plano ganhou, até quando vale e se falta mostrar a boas-vindas. */
  beta: { active: boolean; expiresAt: string; showWelcome: boolean; plan: SubscriptionPlan } | null
  /** Closed beta: participa agora (sem prazo), com qual plano, e se falta mostrar a boas-vindas. */
  closedBeta?: { showWelcome: boolean; plan: SubscriptionPlan } | null
  /** Portão do closed beta ligado e a conta sem convite: só a tela de convite (BR-BETA-006). */
  closedBetaLocked?: boolean
  /** Verificação ligada e e-mail ainda não confirmado. */
  emailVerificationPending: boolean
  name: string
  birthDate: string | null
  username: string
  discriminator: string
  avatarUrl: string | null
  coverUrl: string | null
  role: string
  plan: SubscriptionPlan
  hasPassword: boolean
  termsVersion: string | null
  termsAcceptedAt: string | null
}

export interface AuthSessionResponse {
  user: ApiAuthUser
  accessToken: string
  expiresIn: number
}

export interface PlanDefinition {
  id: SubscriptionPlan
  name: string
  /** Gratuito = 0; Pro/Apex vêm da Aurora Payments (null = ainda sem preço publicado). */
  priceCents: number | null
  featured: boolean
  description: string
  limits: {
    objectives: number
    activeSubjects: number | null
    aiQuestionsPerDay: number | null
    aiTokensPerMonth: number
    aiResponseMaxChars: number
    learningAssistPerDay: number | null
    conversationHistory: number
  }
  features: string[]
}

export type PaidPlan = Exclude<SubscriptionPlan, 'free'>
export type PaymentMethod = 'PIX' | 'CREDIT_CARD'

export interface SubscriptionView {
  id: string
  plan: PaidPlan
  method: PaymentMethod
  /** Estado na Aurora Payments: AWAITING_PAYMENT, ACTIVE, PAST_DUE, CANCELED... */
  status: string
  paidUntil: string | null
  /** Página hospedada da Asaas; só em assinaturas antigas de cartão. */
  checkoutUrl: string | null
  hasAccess: boolean
}

/** Cobrança da assinatura; o comprovante oficial é a página da Asaas. */
export interface PaymentHistoryItem {
  id: string
  plan: PaidPlan
  method: PaymentMethod
  dueDate: string
  amountCents: number
  /** PENDING, PAID, OVERDUE, REFUNDED, CHARGEBACK... */
  state: string
  paidAt: string | null
  receiptUrl: string | null
}

export interface BillingStatus {
  plan: SubscriptionPlan
  subscription: SubscriptionView | null
  syncFailed: boolean
}

export interface PixCharge {
  qrCodeBase64: string
  copyPaste: string
  expirationDate: string
}

export interface SubscribeInput {
  plan: PaidPlan
  method: PaymentMethod
  cpfCnpj: string
  /** Nome impresso no cartão: vira o nome do pagador. */
  holderName?: string
  mobilePhone?: string
  postalCode?: string
  address?: string
  addressNumber?: string
  province?: string
  /** Cartão cifrado no navegador (lib/cardCrypto); só a Aurora Payments abre. */
  encryptedCard?: CardEnvelope
}

export interface CardEncryptionKey {
  kid: string
  alg: string
  spki: string
}

export interface CardEnvelope {
  kid: string
  key: string
  iv: string
  data: string
}

export interface RealtimeTicketResponse {
  ticket: string
  protocol: 'kairya.realtime.v1'
  path: '/api/v1/realtime'
}

export interface MyStudyTopic extends SessionTopicRef {
  disciplineId: string
  unitOrder: number
  topicOrder: number
  /** Aposta do programa, não confirmada no edital (BR-CONTENT-012). */
  possible?: boolean
}

export interface MyStudyPlanResponse {
  studentObjectiveId: string | null
  topics: MyStudyTopic[]
}

/** Assunto do programa do objetivo; `selected` = o aluno escolheu estudar. */
export interface MyStudyTopicChoice extends MyStudyTopic {
  selected: boolean
}

export interface MyTopicChoicesResponse {
  studentObjectiveId: string | null
  topics: MyStudyTopicChoice[]
}

export interface TutorConversationContext {
  topicId?: string
  topic: string
  discipline: string
}

export interface TutorConversationSummary {
  id: string
  title: string
  context: TutorConversationContext | null
  archived: boolean
  createdAt: string
  updatedAt: string
}

export interface TutorConversationMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
}

export interface AiQuotaStatus {
  plan: SubscriptionPlan
  tokens: { used: number; limit: number; remaining: number; percent: number }
  questions: { usedToday: number; limitPerDay: number | null }
  assist: { usedToday: number; limitPerDay: number | null }
  warning: boolean
  allowed: boolean
  blockedReason: 'DAILY_QUESTIONS' | 'DAILY_ASSIST' | 'MONTHLY_TOKENS' | 'ATTACHMENT_TOKENS' | null
  /** Conta ADMIN: sem limite; `tokens.percent` mede contra a cota do Apex e passa de 100. */
  unlimited?: boolean
}

/** Modelo que o plano pode escolher (GET /ai/models). */
export interface AiModelOption {
  id: string
  /** Provedor que atende o modelo (o id já o define). */
  provider: 'groq' | 'deepseek'
  label: string
  description: string
  tier: 'economico' | 'avancado' | 'premium'
  /** Tokens debitados da cota = tokens usados × multiplicador. */
  creditMultiplier: number
  contextWindow: number
}

export interface AiModelCatalog {
  default: 'auto'
  models: AiModelOption[]
}

export interface HeartsStatus {
  plan: SubscriptionPlan
  hearts: number
  max: number
  /** Próxima renovação semanal dos corações (ISO). */
  renewsAt: string
}

export type SupportCategory = 'conta' | 'pagamento' | 'bug' | 'denuncia' | 'lgpd' | 'outro'

export type FeedbackCategory = 'bug' | 'sugestao' | 'elogio' | 'outro'

export type FlashcardRating = 'AGAIN' | 'HARD' | 'GOOD' | 'EASY'

export interface Flashcard {
  id: string
  front: string
  back: string
  topicId: string | null
  discipline: string | null
  box: number
  reviews: number
  lapses: number
  dueAt: string
  lastReviewedAt: string | null
  createdAt: string
}

export interface FlashcardSummary {
  total: number
  due: number
  createdToday: number
  limitPerDay: number
  remainingToday: number
}

export interface PersistentTutorResponse extends TutorChatResponse {
  conversationId: string
  quota?: AiQuotaStatus
  messages: {
    user: TutorConversationMessage
    assistant: TutorConversationMessage
  }
}

/** Texto lido de um anexo do chat (BR-AI-015); o servidor não guarda o arquivo. */
export interface TutorAttachment {
  name: string
  text: string
  /** O texto passou do limite e foi cortado. */
  truncated: boolean
}

export type GoogleAuthResponse =
  | AuthSessionResponse
  | MfaChallengeResponse
  | {
      onboardingRequired: true
      googleOnboardingToken: string
      profile: { email: string; name?: string; pictureUrl?: string }
    }

export type MfaMethod = 'passkey' | 'totp' | 'email' | 'recovery'

/** Senha (ou Google) certa, falta o segundo fator (ADR-013); nenhum cookie ainda. */
export interface MfaChallengeResponse {
  mfaRequired: true
  challengeToken: string
  methods: MfaMethod[]
}

export interface MfaFactor {
  id: string
  kind: 'PASSKEY' | 'TOTP'
  label: string
  /** Domínio da passkey: ela só funciona nele. null no app autenticador. */
  rpId: string | null
  createdAt: string
  lastUsedAt: string | null
}

export interface MfaStatus {
  factors: MfaFactor[]
  recoveryCodesLeft: number
  /** A conta tem MFA ativo (escolha dela, BR-AUTH-011). */
  required: boolean
  totpAvailable: boolean
}

/** Só vem no primeiro fator; o aluno guarda e não vê de novo. */
export interface RecoveryCodesResponse {
  recoveryCodes?: string[]
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string | undefined,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/** O servidor barrou a ação porque o e-mail da conta ainda não foi confirmado (BR-AUTH-001). */
export function isEmailNotVerified(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 403 && error.code === 'EMAIL_NOT_VERIFIED'
}

const MODERATION_CODES = [
  'IMAGE_REJECTED',
  'IMAGE_BLOCKED',
  'ACCOUNT_BANNED',
  'MODERATION_UNAVAILABLE',
]

/** O servidor recusou a imagem (ou sancionou a conta) e já escreveu o motivo em português. */
export function isModerationError(error: unknown): error is ApiError {
  return error instanceof ApiError && MODERATION_CODES.includes(error.code ?? '')
}

let accessToken: string | null = null
let activeOrganizationId: string | null = null
let refreshPromise: Promise<AuthSessionResponse> | null = null

export function setAccessToken(token: string | null): void {
  accessToken = token
}

let upgradeHandler: ((code: string) => void) | null = null

/** Recusa por limite de plano (corações, cota de IA): o app mostra o anúncio de plano pago. */
export function setUpgradeHandler(handler: typeof upgradeHandler): void {
  upgradeHandler = handler
}

let closedBetaLockedHandler: (() => void) | null = null

/** Chamado quando o servidor barra a conta pelo portão do closed beta no meio da sessão. */
export function setClosedBetaLockedHandler(handler: (() => void) | null): void {
  closedBetaLockedHandler = handler
}

let mfaHandler: (() => void) | null = null

/** Sessão sem segundo fator: entrar de novo. */
export function setMfaHandler(handler: typeof mfaHandler): void {
  mfaHandler = handler
}

export function setActiveOrganizationId(id: string | null): void {
  activeOrganizationId = id
}

export function getActiveOrganizationId(): string | null {
  return activeOrganizationId
}

export interface OrganizationMembership {
  id: string
  name: string
  slug: string
  role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER'
}

export interface AgentDocument {
  id: string
  filename: string
  contentType: string
  visibility: 'PRIVATE' | 'ORGANIZATION'
  indexStatus: 'PENDING' | 'INDEXING' | 'READY' | 'FAILED' | 'DELETED'
  indexError: string | null
  ownerUserId: string
  sourceUrl: string | null
  extractionProvider: string | null
  createdAt: string
  updatedAt: string
}

/** Assuntos e começo do texto, lidos na hora do arquivo; nada disso fica gravado. */
/** Estudo guiado (BR-STUDY-013): a pergunta chega sem gabarito; ele só vem na correção. */
export interface StudyQuestion {
  id: string
  prompt: string
  options: { key: 'A' | 'B' | 'C' | 'D'; text: string }[]
}

export interface StudyQuizResult {
  summary: { total: number; correct: number; wrong: number; skipped: number }
  items: {
    id: string
    status: 'CORRECT' | 'WRONG' | 'SKIPPED'
    chosenKey: 'A' | 'B' | 'C' | 'D' | null
    correctKey: 'A' | 'B' | 'C' | 'D'
    concept: string
    explanation: string
  }[]
  /** Pontos com erro ou "não sei": a aula começa por eles. */
  weak: string[]
  /** Pontos totalmente certos: a aula só reforça. */
  strong: string[]
}

/** Uma página da aula (5 a 8): o "pare e pense" termina o texto e a resposta só aparece depois. */
export interface StudyLessonPage {
  concept: string
  title: string
  content: string
  answer: string | null
}

/** Aula em páginas + 3 perguntas de verificação (sem gabarito até a correção). */
export interface StudyLesson {
  pages: StudyLessonPage[]
  checks: StudyQuestion[]
  checksResult: StudyQuizResult | null
}

export type StudyReportReason = 'WRONG_ANSWER' | 'UNCLEAR' | 'OFF_TOPIC' | 'OTHER'

/** BR-STUDY-011: tempo de estudo seguido do passo a passo; `null` = sem limite (ADMIN). */
export interface StudyTimeStatus {
  limitSeconds: number | null
  usedSeconds: number
  remainingSeconds: number | null
  blocked: boolean
  /** Quando recarrega inteiro se não estudar mais (3 h depois do último estudo). */
  rechargeAt: string | null
}

export interface AgentDocumentPreview {
  supported: boolean
  /** Cada assunto (título) com os primeiros pontos; `title: null` = texto antes do 1º título. */
  sections: { title: string | null; items: string[] }[]
}

export interface AsyncJob {
  id: string
  queueName: string
  name: string
  aggregateType: string
  aggregateId: string
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED'
  attempts: number
  maxAttempts: number
  progress: number
  progressMessage: string | null
  result: Record<string, unknown> | null
  lastError: string | null
  deadLetteredAt: string | null
  createdAt: string
  updatedAt: string
}

export interface DocumentOperation {
  document: AgentDocument | null
  job: AsyncJob
}

export interface AgentMemory {
  id: string
  content: string
  visibility: 'PRIVATE' | 'ORGANIZATION'
  origin: string
  createdAt: string
  updatedAt: string
  expiresAt: string | null
}

export type ContentImportStatus = 'RECEBIDA' | 'LIDA' | 'ANALISADA' | 'FALHOU' | 'APLICADA'

export interface ContentImportMatch {
  heading: string
  topicId: string
  topic: string
  subject: string
  /** Faz parte do programa do objetivo: pode entrar na trilha. */
  inObjective: boolean
}

/** Importação de conteúdo (BR-IMPORT-001 a 004): títulos do arquivo ligados ao catálogo. */
export interface ContentImportView {
  id: string
  kind: 'md' | 'docx' | 'pdf'
  status: ContentImportStatus
  failureReason: string | null
  headings: number
  /** Títulos na ordem do arquivo (já disponíveis na situação `LIDA`). */
  titles: string[]
  matched: ContentImportMatch[]
  unmatched: string[]
  addedTopics: number
  /** BR-IMPORT-008: documento da biblioteca do Agent de onde veio; `null` = enviado direto. */
  agentDocumentId: string | null
  /** Por que a análise usou os títulos em vez da IA; `null` = usou a IA (BR-IMPORT-009). */
  analysisNotice?: 'AI_UNAVAILABLE' | 'AI_QUOTA' | null
  /** BR-IMPORT-006: quando o aluno consentiu em mostrar os títulos à equipe. */
  suggestedAt: string | null
  createdAt: string
}

export type ContentImportSummary = ContentImportView

export type PersonalResearchState = 'NONE' | 'PENDING' | 'READY' | 'NO_RESULT' | 'FAILED'

/** Assunto pessoal (BR-PERSONAL-001 a 005): estudo privado, sem pontos de rank e não verificado. */
export interface PersonalTopic {
  id: string
  /** Documento de onde veio (o "Conteúdo pessoal"); `null` = sem documento. */
  importId: string | null
  title: string
  position: number
  research: PersonalResearchState
  sources: { title: string; url: string }[]
  hasMaterial: boolean
  /** Só aconselha: o aluno estuda na ordem que quiser. */
  prerequisites: { id: string; title: string }[]
  /** BR-PERSONAL-006: mesma regra do catálogo; com questões chega a "Dominado", sem rank. */
  status: TopicStatus
  mastery: number
  sessions: number
  reviewStage: number
  lastStudiedAt: string | null
  nextReviewAt: string | null
  reviewDue: boolean
  createdAt: string
}

export interface PersonalTopicDetail extends PersonalTopic {
  material: string | null
}

export const api = {
  listMyOrganizations: () =>
    request<{ items: OrganizationMembership[] }>('/users/me/organizations'),
  createOrganization: (name: string) =>
    request<OrganizationMembership>('/users/me/organizations', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  listAgentDocuments: () => request<{ items: AgentDocument[] }>('/agent/documents'),
  createStudyQuiz: (topic: { id: string; topic: string; discipline: string }, practice = false) =>
    request<{
      id: string
      topic: string
      questions: StudyQuestion[]
      /** Perguntas e aula copiadas de um estudo anterior do assunto: sem IA e sem coração. */
      reused?: boolean
      hearts?: HeartsStatus
    }>('/learning/study/quiz', {
      method: 'POST',
      body: JSON.stringify({ topic, ...(practice ? { practice: true } : {}) }),
    }),
  getStudyQuiz: (id: string) =>
    request<{
      id: string
      topic: string
      questions: StudyQuestion[]
      result: StudyQuizResult | null
      /** Aula antiga, de um texto só. */
      lesson: string | null
      pages: StudyLessonPage[] | null
      checks: StudyQuestion[] | null
      checksResult: StudyQuizResult | null
    }>(`/learning/study/quiz/${encodeURIComponent(id)}`),
  submitStudyAnswers: (id: string, answers: Record<string, string>) =>
    request<StudyQuizResult>(`/learning/study/quiz/${encodeURIComponent(id)}/answers`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),
  /** `review`: revisão rápida (1 a 3 páginas) dos erros de um bloco de questões. */
  getStudyLesson: (id: string, review = false) =>
    request<StudyLesson | { content: string }>(
      `/learning/study/quiz/${encodeURIComponent(id)}/lesson${review ? '?review=1' : ''}`,
      { method: 'POST' },
    ),
  submitStudyChecks: (id: string, answers: Record<string, string>) =>
    request<StudyQuizResult>(`/learning/study/quiz/${encodeURIComponent(id)}/checks`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),
  reportStudyQuestion: (
    id: string,
    questionId: string,
    /** `questionId` é `q<n>` (questão) ou `p<n>` (página da aula, com o texto do aluno em `recall`). */
    report: { reason: StudyReportReason; comment?: string; recall?: string; screenshot?: Blob },
  ) => {
    const path = `/learning/study/quiz/${encodeURIComponent(id)}/questions/${encodeURIComponent(questionId)}/report`
    if (!report.screenshot)
      return request<{ ok: true }>(path, {
        method: 'POST',
        body: JSON.stringify({
          reason: report.reason,
          comment: report.comment,
          recall: report.recall,
        }),
      })
    // Com captura de tela vai multipart; o servidor confere o tipo pelo conteúdo do arquivo.
    const body = new FormData()
    body.set('reason', report.reason)
    if (report.comment) body.set('comment', report.comment)
    if (report.recall) body.set('recall', report.recall)
    body.set('screenshot', report.screenshot, 'captura')
    return request<{ ok: true }>(path, { method: 'POST', body })
  },
  getStudyTime: () => request<StudyTimeStatus>('/users/me/study-time'),
  studyTimeHeartbeat: (seconds: number) =>
    request<StudyTimeStatus>('/users/me/study-time/heartbeat', {
      method: 'POST',
      body: JSON.stringify({ seconds }),
    }),
  getAgentDocumentPreview: (id: string) =>
    request<AgentDocumentPreview>(`/agent/documents/${encodeURIComponent(id)}/preview`),
  uploadAgentDocument: (file: File, visibility: AgentDocument['visibility']) => {
    const body = new FormData()
    body.set('file', file)
    body.set('visibility', visibility)
    return request<DocumentOperation>('/agent/documents', { method: 'POST', body })
  },
  discoverAgentDocument: (url: string, visibility: AgentDocument['visibility']) =>
    request<DocumentOperation>('/agent/documents/discover', {
      method: 'POST',
      body: JSON.stringify({ url, visibility }),
    }),
  reindexAgentDocument: (id: string) =>
    request<DocumentOperation>(`/agent/documents/${encodeURIComponent(id)}/index`, {
      method: 'POST',
    }),
  deleteAgentDocument: (id: string) =>
    request<void>(`/agent/documents/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  listJobs: (limit = 50) => request<{ items: AsyncJob[] }>(`/jobs?limit=${limit}`),
  cancelJob: (id: string) =>
    request<AsyncJob>(`/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  listAgentMemories: (query = '') =>
    request<{ items: AgentMemory[] }>(
      `/agent/memories${query ? `?q=${encodeURIComponent(query)}` : ''}`,
    ),
  createAgentMemory: (content: string, visibility: AgentMemory['visibility']) =>
    request<AgentMemory>('/agent/memories', {
      method: 'POST',
      body: JSON.stringify({ content, visibility }),
    }),
  deleteAgentMemory: (id: string) =>
    request<void>(`/agent/memories/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  getPlans: () => request<{ items: PlanDefinition[] }>('/plans'),
  getCurrentPlan: () => request<PlanDefinition>('/users/me/plan'),
  getMySubscription: () => request<BillingStatus>('/users/me/subscription'),
  subscribe: (input: SubscribeInput) =>
    request<BillingStatus & { pix: PixCharge | null }>('/users/me/subscription', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  getCardEncryptionKey: () => request<CardEncryptionKey>('/users/me/subscription/card-key'),
  getMySubscriptionPix: () => request<PixCharge>('/users/me/subscription/pix'),
  getMySubscriptionPayments: () =>
    request<{ items: PaymentHistoryItem[] }>('/users/me/subscription/payments'),
  cancelMySubscription: () =>
    request<BillingStatus>('/users/me/subscription/cancel', { method: 'POST' }),
  createRealtimeTicket: () =>
    request<RealtimeTicketResponse>('/users/me/realtime-ticket', { method: 'POST' }),
  getMyStudyPlan: (objectiveId?: string) =>
    request<MyStudyPlanResponse>(
      `/users/me/study-plan${objectiveId ? `?objectiveId=${encodeURIComponent(objectiveId)}` : ''}`,
    ),
  getTopicChoices: (objectiveId?: string) =>
    request<MyTopicChoicesResponse>(
      `/users/me/study-plan/topics${objectiveId ? `?objectiveId=${encodeURIComponent(objectiveId)}` : ''}`,
    ),
  chooseTopics: (selectedTopicIds: string[], objectiveId?: string) =>
    request<MyTopicChoicesResponse>(
      `/users/me/study-plan/topics${objectiveId ? `?objectiveId=${encodeURIComponent(objectiveId)}` : ''}`,
      { method: 'PUT', body: JSON.stringify({ selectedTopicIds }) },
    ),
  startContentImport: (file: File, objectiveId?: string) => {
    const body = new FormData()
    body.set('file', file)
    return request<{ id: string; status: ContentImportStatus }>(
      `/users/me/content-imports${objectiveId ? `?objectiveId=${encodeURIComponent(objectiveId)}` : ''}`,
      { method: 'POST', body },
    )
  },
  startAgentDocumentImport: (documentId: string, objectiveId?: string) =>
    request<{ id: string; status: ContentImportStatus }>(
      `/agent/documents/${encodeURIComponent(documentId)}/import${objectiveId ? `?objectiveId=${encodeURIComponent(objectiveId)}` : ''}`,
      { method: 'POST' },
    ),
  getAgentDocumentImport: (documentId: string) =>
    request<{ import: ContentImportView | null }>(
      `/agent/documents/${encodeURIComponent(documentId)}/import`,
    ),
  listPersonalTopics: () =>
    request<{
      researchAvailable: boolean
      /** O teto do mês de todas as contas acabou (não é o plano do aluno). */
      researchPaused: boolean
      /** Pesquisas na web do plano por mês e quantas restam (BR-PERSONAL-003). */
      /** `null` = sem teto do plano (conta ADMIN); o teto global do mês continua valendo. */
      researchLimit: number | null
      researchLeft: number | null
      /** BR-PERSONAL-008: documentos que o plano permite (`null` = sem teto) e os nomes dados. */
      contentLimit: number | null
      contents: { importId: string; name: string }[]
      items: PersonalTopic[]
    }>('/users/me/personal-topics'),
  getPersonalTopic: (id: string) =>
    request<PersonalTopicDetail>(`/users/me/personal-topics/${encodeURIComponent(id)}`),
  studyPersonalTopic: (
    id: string,
    session: {
      confidence: Confidence
      correct?: number
      total?: number
      guessed?: number
      idempotencyKey?: string
    },
  ) =>
    request<PersonalTopic>(`/users/me/personal-topics/${encodeURIComponent(id)}/sessions`, {
      method: 'POST',
      body: JSON.stringify(session),
    }),
  deletePersonalTopic: (id: string) =>
    request<void>(`/users/me/personal-topics/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  personalizeContentImport: (id: string, research: boolean) =>
    request<{ created: number; items: { id: string; title: string }[] }>(
      `/users/me/content-imports/${encodeURIComponent(id)}/personalize`,
      { method: 'POST', body: JSON.stringify({ research }) },
    ),
  renamePersonalContent: (importId: string, name: string) =>
    request<{ importId: string; name: string }>(
      `/users/me/personal-contents/${encodeURIComponent(importId)}`,
      { method: 'PATCH', body: JSON.stringify({ name }) },
    ),
  retryPersonalResearch: (id: string) =>
    request<{ id: string; title: string }>(
      `/users/me/personal-topics/${encodeURIComponent(id)}/research/retry`,
      { method: 'POST' },
    ),
  getContentImport: (id: string) =>
    request<ContentImportView>(`/users/me/content-imports/${encodeURIComponent(id)}`),
  listContentImports: () => request<{ items: ContentImportSummary[] }>('/users/me/content-imports'),
  suggestContentImport: (id: string) =>
    request<ContentImportView>(`/users/me/content-imports/${encodeURIComponent(id)}/suggestion`, {
      method: 'POST',
      body: JSON.stringify({ consent: true }),
    }),
  eraseContentImport: (id: string) =>
    request<void>(`/users/me/content-imports/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  withdrawContentImportSuggestion: (id: string) =>
    request<void>(`/users/me/content-imports/${encodeURIComponent(id)}/suggestion`, {
      method: 'DELETE',
    }),
  applyContentImport: (id: string, objectiveId?: string, topicIds?: string[]) =>
    request<ContentImportView>(
      `/users/me/content-imports/${encodeURIComponent(id)}/apply${objectiveId ? `?objectiveId=${encodeURIComponent(objectiveId)}` : ''}`,
      { method: 'POST', body: JSON.stringify({ topicIds }) },
    ),
  getMyLearningPath: (input: { now: string; objectiveId?: string }) => {
    const query = new URLSearchParams({ now: input.now })
    if (input.objectiveId) query.set('objectiveId', input.objectiveId)
    return request<LearningPath>(`/users/me/learning-path?${query}`)
  },
  getMyProgressSummary: (input: {
    now: string
    timezoneOffsetMinutes: number
    days?: number
    objectiveId?: string
  }) => {
    const query = new URLSearchParams({
      now: input.now,
      timezoneOffsetMinutes: String(input.timezoneOffsetMinutes),
    })
    if (input.days !== undefined) query.set('days', String(input.days))
    if (input.objectiveId) query.set('objectiveId', input.objectiveId)
    return request<ProgressSummary>(`/users/me/progress/summary?${query}`)
  },
  /** Recomendações aprovadas de um assunto do catálogo (`<disciplina>:<assunto>`), BR-RECO-001. */
  getTopicRecommendations: (topicId: string) =>
    request<{ items: Recommendation[] }>(
      `/learning/recommendations?${new URLSearchParams({ topicId })}`,
    ),
  /** Links que a comunidade postou sobre o assunto (id do assunto no catálogo). */
  getTopicCommunityLinks: (topicId: string) =>
    request<{ items: CommunityLink[] }>(`/social/topics/${encodeURIComponent(topicId)}/links`),
  getMyNextActivity: (input: { now: string; objectiveId?: string }) => {
    const query = new URLSearchParams({ now: input.now })
    if (input.objectiveId) query.set('objectiveId', input.objectiveId)
    return request<{ topicId: string | null; decision: StudyDecision | null }>(
      `/users/me/next-activity?${query}`,
    )
  },
  completeMyLearningSession: (input: {
    idempotencyKey: string
    studentObjectiveId?: string
    topicId: string
    completedAt: string
    minutes: number
    correct: number
    total: number
    guessed: number
    confidence: Confidence
  }) =>
    request<TopicProgress>('/users/me/learning/session-outcomes', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  getActiveStudySession: () =>
    request<PersistedStudySession | null>('/users/me/study-sessions/active'),
  startStudySession: (input: {
    topicId: string
    studentObjectiveId?: string
    planSnapshot: Record<string, unknown>
    state: Record<string, unknown>
    elapsedSeconds?: number
    correctAnswers?: number
    totalQuestions?: number
    guessedAnswers?: number
  }) =>
    request<PersistedStudySession>('/users/me/study-sessions', {
      method: 'POST',
      body: JSON.stringify({
        elapsedSeconds: 0,
        correctAnswers: 0,
        totalQuestions: 0,
        guessedAnswers: 0,
        ...input,
      }),
    }),
  checkpointStudySession: (
    sessionId: string,
    input: {
      expectedVersion: number
      state: Record<string, unknown>
      elapsedSeconds: number
      correctAnswers: number
      totalQuestions: number
      guessedAnswers: number
    },
  ) =>
    request<PersistedStudySession>(
      `/users/me/study-sessions/${encodeURIComponent(sessionId)}/checkpoint`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
  transitionStudySession: (
    sessionId: string,
    input: {
      from: PersistedStudySessionStatus
      to: PersistedStudySessionStatus
      expectedVersion: number
    },
  ) =>
    request<PersistedStudySession>(
      `/users/me/study-sessions/${encodeURIComponent(sessionId)}/transition`,
      { method: 'POST', body: JSON.stringify(input) },
    ),
  listFlashcards: (dueOnly = false) =>
    request<{ items: Flashcard[]; summary: FlashcardSummary }>(
      `/users/me/flashcards${dueOnly ? '?due=true' : ''}`,
    ),
  createFlashcard: (input: { front: string; back: string; discipline?: string }) =>
    request<{ card: Flashcard; summary: FlashcardSummary }>('/users/me/flashcards', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateFlashcard: (id: string, input: { front: string; back: string; discipline?: string }) =>
    request<Flashcard>(`/users/me/flashcards/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  deleteFlashcard: (id: string) =>
    request<void>(`/users/me/flashcards/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  reviewFlashcard: (id: string, rating: FlashcardRating) =>
    request<Flashcard>(`/users/me/flashcards/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: JSON.stringify({ rating }),
    }),
  getAiHearts: () => request<HeartsStatus>('/users/me/ai-hearts'),
  getAiUsage: () => request<AiQuotaStatus>('/users/me/ai-usage'),
  getAiModels: () => request<AiModelCatalog>('/ai/models'),
  listMyConversations: () =>
    request<{ items: TutorConversationSummary[] }>('/users/me/conversations'),
  createMyConversation: (input: { title: string; context?: TutorConversationContext }) =>
    request<TutorConversationSummary>('/users/me/conversations', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  getMyConversationMessages: (conversationId: string) =>
    request<{ items: TutorConversationMessage[] }>(
      `/users/me/conversations/${encodeURIComponent(conversationId)}/messages`,
    ),
  sendMyConversationMessage: (
    conversationId: string,
    input: {
      message: string
      /** `topicId` incluso: num assunto pessoal, o servidor junta o material da web. */
      context?: TutorConversationContext
      /** Ausente = automático (o servidor escolhe dentro do plano). */
      model?: string
      /** Texto de uma parte da tela escolhida pelo aluno (o servidor limpa e limita). */
      selection?: string
      /** Nome da rota aberta; o servidor só aceita as telas que conhece (BR-AI-014). */
      page?: string
      /** Texto do anexo lido antes; vai em toda mensagem porque o servidor não o guarda. */
      attachment?: { name: string; text: string }
    },
  ) =>
    request<PersistentTutorResponse>(
      `/users/me/conversations/${encodeURIComponent(conversationId)}/messages`,
      { method: 'POST', body: JSON.stringify(input) },
    ),
  /** PDF, DOCX, TXT, MD ou foto (lida por IA, conta na cota); devolve só o texto. */
  uploadTutorAttachment: (file: File) => {
    const body = new FormData()
    body.set('file', file)
    return request<TutorAttachment>('/users/me/conversations/attachments', {
      method: 'POST',
      body,
    })
  },
  updateMyConversation: (conversationId: string, input: { title?: string; archived?: boolean }) =>
    request<{ ok: true }>(`/users/me/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  deleteMyConversation: (conversationId: string) =>
    request<void>(`/users/me/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'DELETE',
    }),
  getContext: () => request<SystemContext>('/system/context'),
  getSessionPlan: (input: SessionPlanRequest) =>
    request<SessionPlan>('/learning/session-plan', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  applySessionOutcome: (previous: TopicProgress | null, outcome: SessionOutcome) =>
    request<TopicProgress>('/learning/session-outcome', {
      method: 'POST',
      body: JSON.stringify({ previous, outcome }),
    }),
  getLearningPath: (input: {
    topics: StarterTopic[]
    progress: TopicProgress[]
    inProgressTopicIds: string[]
    now: string
  }) => request<LearningPath>('/learning/path', { method: 'POST', body: JSON.stringify(input) }),
  getProgressSummary: (input: {
    history: SessionRecord[]
    progress: (TopicProgress & { disciplineId: string; discipline: string })[]
    now: string
    timezoneOffsetMinutes: number
    days?: number
  }) =>
    request<ProgressSummary>('/learning/progress-summary', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  validateProfile: (input: Partial<PublicProfile>) =>
    request<ProfileValidation>('/social/profile/validate', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  getAchievements: (stats: AchievementStats) =>
    request<{ items: Achievement[] }>('/social/achievements', {
      method: 'POST',
      body: JSON.stringify(stats),
    }),
  getRankLadder: () => request<RankLadder>('/social/rank/ladder'),
  getRank: (input: { masterySum: number; overdueReviews: number }) =>
    request<UserRank>('/social/rank', { method: 'POST', body: JSON.stringify(input) }),
  // Diagnóstico inicial (backend P2/P2b). Enquanto não existir, as chamadas
  // falham e a tela cai no modo degradado ("Nunca vi" / "Pular").
  getDiagnosticQuestions: (topic: SessionTopicRef, concepts?: ConceptRef[]) =>
    request<DiagnosticQuestionsResponse>('/learning/diagnostic/questions', {
      method: 'POST',
      body: JSON.stringify({ topic, ...(concepts?.length ? { concepts } : {}) }),
    }),
  getPlacement: (input: DiagnosticInput) =>
    request<Placement>('/learning/diagnostic/placement', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  getLearningAssist: (input: {
    kind: AssistKind
    topic: string
    discipline: string
    /** `personal:<uuid>`: o servidor usa o título e o material do assunto pessoal. */
    topicId?: string
  }) =>
    request<{ content: string; hearts?: HeartsStatus }>('/learning/assist', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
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
  analyzeReasoning: (input: ReasoningContextRequest) =>
    request<ReasoningAnalysis & { quota?: AiQuotaStatus }>('/learning/reasoning/analyze', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  getSocraticLadder: (input: ReasoningContextRequest) =>
    request<SocraticLadder & { quota?: AiQuotaStatus }>('/learning/reasoning/socratic', {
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
  getSubjects: (goal: string) =>
    request<{ items: CatalogOption[] }>(`/onboarding/subjects?goal=${encodeURIComponent(goal)}`),
  getStarterTopics: (input: StarterTopicsRequest) =>
    request<{ items: StarterTopic[] }>('/onboarding/starter-topics', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  validateObjective: (existing: ObjectiveRef[], candidate: ObjectiveRef) =>
    request<ObjectiveValidation>('/onboarding/objectives/validate', {
      method: 'POST',
      body: JSON.stringify({ existing, candidate }),
    }),
  getObjectiveLimits: () =>
    request<{ limits: Record<SubscriptionPlan, number> }>('/onboarding/objectives/limits'),
  getSharedTopics: (objectives: (StarterTopicsRequest & { id: string })[]) =>
    request<SharedTopicsResponse>('/onboarding/shared-topics', {
      method: 'POST',
      body: JSON.stringify({ objectives }),
    }),
  getCurriculum: (input: StarterTopicsRequest) =>
    request<Curriculum>('/onboarding/curriculum', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  verifyEmail: (token: string) =>
    request<void>('/auth/email/verify', { method: 'POST', body: JSON.stringify({ token }) }),
  forgotPassword: (email: string, captchaToken?: string) =>
    request<void>('/auth/password/forgot', {
      method: 'POST',
      body: JSON.stringify({ email, captchaToken }),
    }),
  resetPassword: (token: string, newPassword: string) =>
    request<void>('/auth/password/reset', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    }),
  sendFeedback: (input: { category: FeedbackCategory; message: string; page: string }) =>
    request<{ ok: true; id: string }>('/feedback', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  openSupportTicket: (input: {
    name: string
    email: string
    category: SupportCategory
    subject: string
    message: string
    website: string
  }) =>
    request<{ ok: true; protocol: string }>('/support/tickets', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  betaWelcomeSeen: () => request<void>('/auth/beta/welcome-seen', { method: 'POST' }),
  closedBetaWelcomeSeen: () => request<void>('/auth/closed-beta/welcome-seen', { method: 'POST' }),
  resendEmailVerification: () =>
    request<{ sent: boolean; reason?: string }>('/auth/email/resend', { method: 'POST' }),
  verifyCaptcha: (token: string) =>
    request<{ success: boolean }>('/auth/captcha/verify', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  register: (input: {
    name: string
    email: string
    password: string
    passwordConfirmation: string
    birthDate: string
    acceptedTerms: boolean
    termsVersion: string
    captchaToken?: string
    googleOnboardingToken?: string
    closedBetaInviteToken?: string
  }) =>
    request<AuthSessionResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  login: (email: string, password: string, captchaToken?: string) =>
    request<AuthSessionResponse | MfaChallengeResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, captchaToken }),
    }),
  loginWithGoogle: (credential: string) =>
    request<GoogleAuthResponse>('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    }),
  mfaVerify: (input: {
    challengeToken: string
    method: MfaMethod
    code?: string
    response?: unknown
  }) =>
    request<AuthSessionResponse>('/auth/mfa/verify', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  mfaSendEmail: (challengeToken: string) =>
    request<void>('/auth/mfa/email', { method: 'POST', body: JSON.stringify({ challengeToken }) }),
  mfaPasskeyOptions: (challengeToken: string) =>
    request<PublicKeyCredentialRequestOptionsJSON>('/auth/mfa/passkey/options', {
      method: 'POST',
      body: JSON.stringify({ challengeToken }),
    }),
  mfaStatus: () => request<MfaStatus>('/auth/mfa'),
  startTotp: (label?: string) =>
    request<{ secret: string; otpauthUri: string; qrSvg: string }>('/auth/mfa/totp', {
      method: 'POST',
      body: JSON.stringify({ label }),
    }),
  confirmTotp: (code: string) =>
    request<RecoveryCodesResponse>('/auth/mfa/totp/confirm', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  passkeyRegisterOptions: () =>
    request<{ enrollToken: string; options: PublicKeyCredentialCreationOptionsJSON }>(
      '/auth/mfa/passkey/register/options',
      { method: 'POST' },
    ),
  registerPasskey: (enrollToken: string, response: unknown, label?: string) =>
    request<RecoveryCodesResponse>('/auth/mfa/passkey/register', {
      method: 'POST',
      body: JSON.stringify({ enrollToken, response, label }),
    }),
  removeMfaFactor: (id: string) =>
    request<void>(`/auth/mfa/factors/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  regenerateRecoveryCodes: () =>
    request<{ recoveryCodes: string[] }>('/auth/mfa/recovery-codes', { method: 'POST' }),
  revokeOtherSessions: () =>
    request<{ revoked: number }>('/auth/sessions/revoke-others', { method: 'POST' }),
  refreshSession: () => refreshSession(),
  getCurrentUser: () => request<ApiAuthUser>('/auth/me'),
  getCurrentTerms: () =>
    request<{
      current: { version: string; body: string; summary: string; publishedAt: string } | null
    }>('/legal/terms'),
  acceptTerms: () =>
    request<{ ok: true; version: string }>('/legal/terms/accept', { method: 'POST' }),
  logout: () => logoutSession(),
  verifyPassword: (password: string) =>
    request<void>('/auth/verify-password', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<AuthSessionResponse>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  /** Conta com senha confirma com a senha; conta do Google, digitando EXCLUIR. */
  deleteAccount: (proof: { password: string } | { confirmation: string }) =>
    request<void>('/auth/account', {
      method: 'DELETE',
      body: JSON.stringify(proof),
    }),
  /** Nome e @usuário#ID da conta. */
  updateAccount: (input: { name?: string; username?: string; discriminator?: string }) =>
    request<ApiAuthUser>('/auth/me', { method: 'PATCH', body: JSON.stringify(input) }),
  /** Plano de estudo salvo na conta (null = ainda não fez o onboarding nela). */
  getStudyPlan: () => request<{ plan: StoredStudyPlan | null }>('/study/plan'),
  saveStudyPlan: (plan: unknown) =>
    request<StoredStudyPlan>('/study/plan', {
      method: 'PUT',
      body: JSON.stringify(plan),
    }),
}

export interface StoredStudyPlan {
  /** Mesmo formato que o store de onboarding guarda (validado no backend). */
  plan: Record<string, unknown>
  updatedAt: string
}

async function refreshSession(): Promise<AuthSessionResponse> {
  if (refreshPromise) return refreshPromise
  const rotate = () => request<AuthSessionResponse>('/auth/refresh', { method: 'POST' }, false)
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  // A trava é compartilhada entre abas da mesma origem. Cada aba espera o cookie
  // rotacionado pela anterior antes de iniciar seu próprio refresh.
  refreshPromise = (locks ? locks.request('apex-auth-refresh', rotate) : rotate())
    .then((session) => {
      setAccessToken(session.accessToken)
      return session
    })
    .finally(() => {
      refreshPromise = null
    })
  return refreshPromise
}

async function logoutSession(): Promise<void> {
  if (refreshPromise) {
    try {
      await refreshPromise
    } catch {
      // O refresh já falhou; ainda limpamos o cookie no servidor.
    }
  }
  try {
    await request<void>('/auth/logout', { method: 'POST' }, false)
  } finally {
    setAccessToken(null)
  }
}

async function request<T>(path: string, init?: RequestInit, retry = true): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(activeOrganizationId ? { 'X-Organization-Id': activeOrganizationId } : {}),
      ...init?.headers,
    },
  })

  if (response.status === 401 && retry && !path.startsWith('/auth/')) {
    try {
      await refreshSession()
      return request<T>(path, init, false)
    } catch {
      setAccessToken(null)
    }
  }

  if (!response.ok) {
    let body: { code?: string; message?: string | string[] } = {}
    try {
      body = (await response.json()) as typeof body
    } catch {
      // Resposta sem JSON: usa uma mensagem estável abaixo.
    }
    const message = Array.isArray(body.message) ? body.message.join(', ') : body.message
    if (response.status === 403 && body.code === 'CLOSED_BETA_INVITE_REQUIRED') {
      closedBetaLockedHandler?.()
    }
    if (response.status === 401 && body.code === 'MFA_REQUIRED') mfaHandler?.()
    if (response.status === 429 && body.code) upgradeHandler?.(body.code)
    // 502/504 sem JSON vêm do proxy ou do Cloudflare (página HTML): mensagem amigável no lugar do código.
    const gateway = response.status === 502 || response.status === 504
    // 413 do nginx vem como página HTML, sem JSON: nunca mostrar "Erro HTTP 413".
    const tooLarge = response.status === 413
    throw new ApiError(
      response.status,
      body.code,
      message ||
        (gateway
          ? 'O serviço está indisponível no momento. Tente de novo em instantes.'
          : tooLarge
            ? 'O envio é grande demais.'
            : `Erro HTTP ${response.status}`),
    )
  }

  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

/** Chamada autenticada genérica (token, refresh e erros) pros clientes por domínio, como o social. */
export const apiRequest = request
