import type { PanelArea } from '../admin/panel-access.js';
import type { SubscriptionPlan } from '../subscription/plan-catalog.js';

export type AccountRole =
  'STUDENT' | 'EDUCATOR' | 'REVIEWER' | 'ADMIN' | 'SERVICE';
export type AccountStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'DELETED';

export interface AccountBeta {
  enrolledAt: string;
  expiresAt: string;
  /** Plano que a entrada deu (gravado na entrada; mudar a constante não altera quem já entrou). */
  plan: SubscriptionPlan;
  /** A boas-vindas do beta já foi mostrada. */
  welcomeSeen: boolean;
}

export interface AuthAccount {
  id: string;
  email: string;
  passwordHash: string | null;
  role: AccountRole;
  plan: SubscriptionPlan;
  status: AccountStatus;
  emailVerifiedAt: string | null;
  name: string;
  birthDate: string | null;
  timezone: string;
  username: string;
  discriminator: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  termsVersion: string | null;
  termsAcceptedAt: string | null;
  /** Entrada no programa beta; `plan` já considera o plano do beta enquanto vigente. */
  beta: AccountBeta | null;
  /** Participa do closed beta agora (BR-BETA-003); `plan` já considera o plano do grupo. */
  closedBeta: { welcomeSeen: boolean } | null;
  /** Áreas do painel que a conta usa agora (BR-ADMIN-007); ADMIN ativa tem todas. */
  panelAreas: PanelArea[];
  /** Portão do closed beta ligado e a conta sem convite nem papel de equipe (BR-BETA-006). */
  closedBetaLocked: boolean;
  /** Tem segundo fator confirmado (passkey ou app autenticador) — ADR-013. */
  mfaEnabled: boolean;
}

/** Conta vista pela sessão: diz se a sessão passou pelo segundo fator. */
export type SessionAccount = AuthAccount & { sessionMfaVerified: boolean };

export interface CreatePasswordAccountInput {
  email: string;
  passwordHash: string;
  name: string;
  birthDate: string;
  username: string;
  discriminator: string;
  termsVersion: string;
  status: 'PENDING' | 'ACTIVE';
  emailVerified: boolean;
  verificationTokenHash?: string;
  verificationExpiresAt?: Date;
  externalIdentity?: {
    provider: 'GOOGLE';
    subject: string;
    email: string;
  };
  ipAddress?: string;
  userAgent?: string;
}

export interface SessionMetadata {
  ipAddress?: string;
  userAgent?: string;
  deviceName?: string;
}

export interface AccountDeletionResult {
  deleted: boolean;
  /** Arquivos de documentos que ficavam fora do banco e precisam ser apagados do storage e do RAG. */
  orphanedFiles: { storageKey: string; ragDocumentId: string | null }[];
}

export interface AuthRepository {
  /** Versão vigente dos termos publicada no painel; `null` se ainda não há (vale a do ambiente). */
  currentTermsVersion(): Promise<string | null>;
  createPasswordAccount(
    input: CreatePasswordAccountInput,
  ): Promise<AuthAccount>;
  findByEmail(email: string): Promise<AuthAccount | null>;
  findByIdForUser(userId: string): Promise<AuthAccount | null>;
  findByActiveSessionForUser(
    userId: string,
    sessionId: string,
  ): Promise<SessionAccount | null>;
  findByExternalIdentity(
    provider: 'GOOGLE',
    subject: string,
  ): Promise<AuthAccount | null>;
  updateProfile(
    userId: string,
    input: { name?: string; username?: string; discriminator?: string },
  ): Promise<AuthAccount | null>;
  linkExternalIdentity(input: {
    userId: string;
    provider: 'GOOGLE';
    subject: string;
    email: string;
  }): Promise<void>;
  createSession(input: {
    userId: string;
    refreshTokenHash: string;
    expiresAt: Date;
    metadata: SessionMetadata;
    /** Sessão aberta depois do segundo fator. */
    mfaVerified?: boolean;
  }): Promise<string>;
  /** Sessão em modo de cadastro do fator passa a valer como verificada. */
  markSessionMfaVerified(userId: string, sessionId: string): Promise<void>;
  /** Derruba todas as sessões menos a atual; devolve quantas caíram. */
  revokeOtherSessions(userId: string, keepSessionId: string): Promise<number>;
  /** Já houve sessão (mesmo antiga) com este navegador; decide o alerta de login novo. */
  hasSessionFromAgent(userId: string, userAgent: string): Promise<boolean>;
  rotateSession(input: {
    currentTokenHash: string;
    nextTokenHash: string;
    nextExpiresAt: Date;
  }): Promise<{
    account: AuthAccount;
    sessionId: string;
    /** `false`: o token recebido já tinha sido trocado há segundos (outra aba); nada mudou. */
    rotated: boolean;
  } | null>;
  revokeSession(refreshTokenHash: string): Promise<void>;
  revokeAllSessions(userId: string): Promise<void>;
  /** Remove sessões expiradas ou revogadas além da janela operacional. */
  purgeExpiredSessions(retentionDays: number): Promise<number>;
  updatePassword(
    userId: string,
    expectedPasswordHash: string,
    passwordHash: string,
  ): Promise<boolean>;
  /**
   * Exclui a conta e tudo que depende dela, numa transação (BR-AUTH-004). Passa o hash
   * atual da senha (ou `null` para conta sem senha) para a exclusão só valer se a
   * conta não mudou desde a prova de identidade.
   */
  deleteAccount(
    userId: string,
    expectedPasswordHash: string | null,
  ): Promise<AccountDeletionResult>;
  /** O e-mail (pelo hash) pertence a uma conta banida (o banimento sobrevive à exclusão). */
  isEmailBanned(emailHash: string): Promise<boolean>;
  verifyEmail(tokenHash: string): Promise<AuthAccount | null>;
  /** Registra a entrada no beta (uma por conta; repetir não muda nada). */
  enrollBeta(input: {
    userId: string;
    plan: AuthAccount['plan'];
    enrolledAt: Date;
    expiresAt: Date;
  }): Promise<void>;
  markBetaWelcomeSeen(userId: string): Promise<void>;
  markClosedBetaWelcomeSeen(userId: string): Promise<void>;
  /** Portão do closed beta, convite aberto do e-mail e se o hash do token do link bate (cadastro). */
  closedBetaAdmission(
    email: string,
    inviteTokenHash: string | null,
  ): Promise<{
    gateEnabled: boolean;
    openInvite: boolean;
    inviteTokenMatches: boolean;
  }>;
  /** Suspende a conta (banimento), derruba as sessões e registra o motivo. */
  suspendAccount(userId: string, reason: string): Promise<void>;
  /** Novo link de verificação para uma conta que já existe (reenvio). */
  createVerificationToken(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void>;
  /** Novo link de recuperação de senha; os anteriores deixam de valer. */
  createPasswordResetToken(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void>;
  /** Último pedido e quantos saíram nas últimas 24 horas. */
  passwordResetStats(
    userId: string,
  ): Promise<{ lastSentAt: Date | null; sentLast24h: number }>;
  /**
   * Consome o token (uso único), troca a senha e derruba todas as sessões, numa
   * transação. `null` (token intacto) se o token não vale ou a conta não pode trocar.
   */
  resetPassword(
    tokenHash: string,
    passwordHash: string,
  ): Promise<{ userId: string } | null>;
  /** Último envio e quantos e-mails de verificação saíram nas últimas 24 horas. */
  verificationEmailStats(
    userId: string,
  ): Promise<{ lastSentAt: Date | null; sentLast24h: number }>;
}

export type AccountConflictField =
  'email' | 'username' | 'externalIdentity' | 'unknown';

export class AccountConflictError extends Error {
  constructor(
    public readonly field: AccountConflictField,
    message = 'account conflict',
  ) {
    super(message);
    this.name = 'AccountConflictError';
  }
}

export const AUTH_REPOSITORY = Symbol('AUTH_REPOSITORY');
