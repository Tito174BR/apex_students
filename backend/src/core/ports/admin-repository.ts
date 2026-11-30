import type { FeedbackStatus, ReportOutcome } from '../admin/admin-policy.js';
import type { SubscriptionPlan } from '../subscription/plan-catalog.js';
import type { PanelArea } from '../admin/panel-access.js';

export interface AdminOverview {
  users: {
    total: number;
    newLast7Days: number;
    suspended: number;
    pendingEmail: number;
  };
  plans: Record<SubscriptionPlan, number>;
  beta: { enrolled: number; active: number };
  ai: { tokensThisMonth: number; usersThisMonth: number };
  moderation: { openReports: number; usersAtRisk: number };
  feedback: { new: number };
}

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  username: string;
  role: string;
  status: string;
  /** Plano que vale hoje (já considera o beta). */
  plan: SubscriptionPlan;
  paidPlan: SubscriptionPlan;
  betaUntil: string | null;
  emailVerified: boolean;
  createdAt: string;
}

export interface AdminUserDetail extends AdminUserRow {
  birthDate: string | null;
  ban: { reason: string; bannedAt: string } | null;
  strikes: {
    imageStrikes: number;
    messageBlocks: number;
    contactWarnings: number;
    reportsAgainst: number;
  };
  feedbackCount: number;
  lastSessionAt: string | null;
  recentActions: AdminActionRow[];
}

export interface AdminActionRow {
  id: string;
  adminName: string | null;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  createdAt: string;
}

export interface AdminReportRow {
  messageId: string;
  reporterId: string;
  reporterName: string;
  authorId: string;
  authorName: string;
  authorStatus: string;
  body: string;
  safetyFlags: string[];
  reason: string;
  reportedAt: string;
  resolution: ReportOutcome | null;
  resolvedAt: string | null;
}

export interface AdminFeedbackRow {
  id: string;
  userId: string;
  userName: string;
  category: string;
  message: string;
  page: string | null;
  status: FeedbackStatus;
  /** O aluno anexou uma captura de tela (o arquivo se lê por `feedbackScreenshot`). */
  hasScreenshot: boolean;
  createdAt: string;
}

export interface AdminSentEmailRow {
  id: string;
  to: string;
  cc: string | null;
  subject: string;
  sentAt: string;
}

export interface AdminSentEmail extends AdminSentEmailRow {
  text: string;
  html: string | null;
  messageId: string | null;
}

/** O que o admin pede para enviar: `html` é o corpo cru, que o mailer limpa antes de enviar. */
export interface AdminOutgoingEmail {
  to: string;
  cc: string | null;
  subject: string;
  html: string;
  attachments: { filename: string; content: Buffer; contentType?: string }[];
}

/** O que foi de fato enviado (corpo já limpo e dentro do modelo); é isto que se guarda. */
export interface AdminSentContent {
  messageId: string | null;
  html: string;
  text: string;
}

export type AdminEmailRecord = Pick<
  AdminOutgoingEmail,
  'to' | 'cc' | 'subject'
> &
  Pick<AdminSentContent, 'html' | 'text'>;

export interface AdminEmailMailer {
  send(input: AdminOutgoingEmail): Promise<AdminSentContent>;
}

export const ADMIN_EMAIL_MAILER = Symbol('ADMIN_EMAIL_MAILER');

export type ClosedBetaStatus = 'INVITED' | 'ACTIVE' | 'ENDED';

/** Um convite do closed beta e, se a conta já existe, o uso dela no período. */
export interface AdminClosedBetaMember {
  id: string;
  email: string;
  status: ClosedBetaStatus;
  invitedAt: string;
  invitedBy: string | null;
  welcomeSeenAt: string | null;
  endedAt: string | null;
  user: {
    id: string;
    name: string;
    username: string;
    lastSessionAt: string | null;
    studySessions: number;
    attempts: number;
    aiTokens: number;
    feedbackCount: number;
    ticketCount: number;
  } | null;
}

/** Feedback e chamados de suporte feitos por quem está ou esteve no closed beta, no período. */
export interface AdminClosedBetaActivity {
  kind: 'FEEDBACK' | 'TICKET';
  id: string;
  email: string;
  name: string;
  category: string;
  text: string;
  status: string;
  createdAt: string;
}

/** Quem entra no painel e em quais áreas (BR-ADMIN-007). */
export interface AdminPanelAccessEntry {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  /** Áreas em vigor agora (ADMIN ativa = todas; conta inativa = nenhuma). */
  areas: PanelArea[];
  grantedByName: string | null;
  updatedAt: string | null;
}

export interface AdminPanelAccessTarget {
  id: string;
  role: string;
  status: string;
  emailVerifiedAt: string | null;
}

export interface AdminClosedBeta {
  /** Portão ligado: só entra quem tem convite ou é da equipe (BR-BETA-006). */
  gate: { enabled: boolean; reason: string | null; updatedAt: string };
  members: AdminClosedBetaMember[];
  activity: AdminClosedBetaActivity[];
  actions: AdminActionRow[];
}

/** E-mail do convite com o token do link; sem SMTP o painel avisa que o convite não saiu. */
export interface ClosedBetaMailer {
  sendClosedBetaInvite(input: { email: string; token: string }): Promise<void>;
}

export const CLOSED_BETA_MAILER = Symbol('CLOSED_BETA_MAILER');

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminRepository {
  overview(adminId: string): Promise<AdminOverview>;
  listUsers(
    adminId: string,
    filter: {
      search: string;
      status: string | null;
      page: { offset: number; pageSize: number };
    },
  ): Promise<{ items: AdminUserRow[]; total: number }>;
  userDetail(adminId: string, userId: string): Promise<AdminUserDetail | null>;
  /** Suspende e registra na auditoria, na mesma transação. */
  suspendUser(
    adminId: string,
    userId: string,
    reason: string,
  ): Promise<boolean>;
  reactivateUser(
    adminId: string,
    userId: string,
    reason: string,
  ): Promise<boolean>;
  /** Derruba todas as sessões ativas e audita; devolve quantas caíram. */
  revokeUserSessions(
    adminId: string,
    userId: string,
    reason: string,
  ): Promise<number>;
  /** Apaga fatores, códigos de recuperação e desafios, derruba as sessões e audita; devolve quantos fatores saíram. */
  resetUserMfa(
    adminId: string,
    userId: string,
    reason: string,
  ): Promise<number>;
  listReports(
    adminId: string,
    filter: { open: boolean; page: { offset: number; pageSize: number } },
  ): Promise<{ items: AdminReportRow[]; total: number }>;
  /** Resolve a denúncia; com `AUTHOR_SUSPENDED` suspende o autor junto. `null` = denúncia não encontrada. */
  resolveReport(
    adminId: string,
    input: {
      messageId: string;
      reporterId: string;
      outcome: ReportOutcome;
      reason: string;
    },
  ): Promise<{ authorId: string; suspended: boolean } | null>;
  listFeedback(
    adminId: string,
    filter: {
      status: FeedbackStatus | null;
      page: { offset: number; pageSize: number };
    },
  ): Promise<{ items: AdminFeedbackRow[]; total: number }>;
  /** Chave e tipo da captura do feedback; `null` se não existe ou não tem captura. */
  feedbackScreenshot(
    adminId: string,
    feedbackId: string,
  ): Promise<{ key: string; contentType: string } | null>;
  setFeedbackStatus(
    adminId: string,
    feedbackId: string,
    status: FeedbackStatus,
  ): Promise<boolean>;
  listActions(adminId: string, limit: number): Promise<AdminActionRow[]>;
  /** Ação cujo efeito está fora do banco (ex.: pagamentos): só registra na auditoria. */
  recordUserAction(
    adminId: string,
    userId: string,
    action: string,
    reason: string,
  ): Promise<void>;
  /** Mudança feita na Aurora Payments (preço, integração, webhook): só registra na auditoria. */
  recordPaymentsAction(
    adminId: string,
    action: string,
    targetId: string,
    reason: string,
  ): Promise<void>;
  listSentEmails(
    adminId: string,
    page: { offset: number; pageSize: number },
  ): Promise<{ items: AdminSentEmailRow[]; total: number }>;
  sentEmail(adminId: string, id: string): Promise<AdminSentEmail | null>;
  recordSentEmail(
    adminId: string,
    email: AdminEmailRecord,
    messageId: string | null,
    reason: string,
  ): Promise<void>;
  closedBeta(adminId: string): Promise<AdminClosedBeta>;
  /** Grava só o hash do token do link. `null` = já existe convite aberto para o e-mail. */
  inviteClosedBeta(
    adminId: string,
    email: string,
    tokenHash: string,
  ): Promise<{ id: string } | null>;
  /** Troca o hash do token de um convite aberto (o link antigo deixa de valer); `null` = não existe ou já encerrado. */
  resendClosedBetaInvite(
    adminId: string,
    inviteId: string,
    tokenHash: string,
  ): Promise<{ email: string } | null>;
  /** Encerra um convite aberto; `false` = não existe ou já encerrado. */
  removeClosedBeta(
    adminId: string,
    inviteId: string,
    reason: string,
  ): Promise<boolean>;
  /** Encerra todos os convites abertos; devolve quantos. */
  endClosedBeta(adminId: string, reason: string): Promise<number>;
  setClosedBetaGate(
    adminId: string,
    enabled: boolean,
    reason: string,
  ): Promise<void>;
  panelAccess(adminId: string): Promise<AdminPanelAccessEntry[]>;
  findPanelAccessTarget(
    adminId: string,
    email: string,
  ): Promise<AdminPanelAccessTarget | null>;
  /** Lista vazia revoga o acesso. */
  setPanelAccess(
    adminId: string,
    userId: string,
    areas: readonly PanelArea[],
    reason: string,
  ): Promise<void>;
}

export const ADMIN_REPOSITORY = Symbol('ADMIN_REPOSITORY');
