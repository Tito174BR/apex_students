import type { AccountRole } from './auth-repository.js';

export interface TermsVersion {
  version: string;
  body: string;
  summary: string;
  publishedAt: string;
}

export interface TermsHistoryRow {
  version: string;
  summary: string;
  publishedAt: string;
  publishedByName: string | null;
  /** Quantas contas ainda não aceitaram esta versão. */
  pendingAcceptance: number;
}

export interface TermsRecipient {
  userId: string;
  email: string;
  name: string;
}

export interface TermsRepository {
  /** Versão vigente (a mais recente); `null` se o banco ainda não tem nenhuma. */
  current(): Promise<TermsVersion | null>;
  history(adminId: string, limit: number): Promise<TermsHistoryRow[]>;
  /** Cria a próxima versão e grava na auditoria, na mesma transação. */
  publish(
    adminId: string,
    input: { body: string; summary: string },
  ): Promise<TermsVersion>;
  /** O aluno aceita a versão (consentimento); repetir não duplica. */
  accept(
    userId: string,
    role: AccountRole,
    version: string,
    meta: { ipAddress: string | null; userAgent: string | null },
  ): Promise<void>;
  /** Contas ativas que ainda não aceitaram nem foram avisadas por e-mail desta versão. */
  pendingNotices(version: string, limit: number): Promise<TermsRecipient[]>;
  recordNotice(version: string, userId: string, sent: boolean): Promise<void>;
}

export const TERMS_REPOSITORY = Symbol('TERMS_REPOSITORY');

export interface TermsMailer {
  sendTermsUpdated(input: {
    email: string;
    name: string;
    summary: string;
    version: string;
  }): Promise<void>;
}

export const TERMS_MAILER = Symbol('TERMS_MAILER');
