// Painel de admin (BR-ADMIN-001 a 006; acesso por área em panel-access.ts). Regras puras: quem pode agir, sobre quem e com que justificativa.

export const ADMIN_PAGE_SIZE_DEFAULT = 20;
export const ADMIN_PAGE_SIZE_MAX = 100;
export const REASON_MIN = 5;
export const REASON_MAX = 200;

export type ModerationDecision =
  | { ok: true }
  | {
      ok: false;
      reason: 'SELF' | 'PROTECTED_ROLE' | 'NOT_ACTIVE' | 'NOT_SUSPENDED';
    };

/** Admin não suspende a si mesmo nem a outros admins ou ao serviço: isso se faz no banco, de propósito. */
export function canSuspend(input: {
  actorId: string;
  target: { id: string; role: string; status: string };
}): ModerationDecision {
  if (input.target.id === input.actorId) return { ok: false, reason: 'SELF' };
  if (input.target.role === 'ADMIN' || input.target.role === 'SERVICE') {
    return { ok: false, reason: 'PROTECTED_ROLE' };
  }
  if (input.target.status !== 'ACTIVE')
    return { ok: false, reason: 'NOT_ACTIVE' };
  return { ok: true };
}

/** Derrubar sessões e zerar o segundo fator: nunca a própria conta nem admin/serviço (ADR-013). */
export function canResetSecurity(input: {
  actorId: string;
  target: { id: string; role: string };
}): ModerationDecision {
  if (input.target.id === input.actorId) return { ok: false, reason: 'SELF' };
  if (input.target.role === 'ADMIN' || input.target.role === 'SERVICE') {
    return { ok: false, reason: 'PROTECTED_ROLE' };
  }
  return { ok: true };
}

export function canReactivate(target: { status: string }): ModerationDecision {
  return target.status === 'SUSPENDED'
    ? { ok: true }
    : { ok: false, reason: 'NOT_SUSPENDED' };
}

/** Toda ação do painel exige uma justificativa, que vai para a trilha de auditoria. */
export function validateReason(value: unknown): string {
  const reason =
    typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (reason.length < REASON_MIN) {
    throw new Error(`Informe o motivo (pelo menos ${REASON_MIN} caracteres).`);
  }
  if (reason.length > REASON_MAX) {
    throw new Error(`O motivo pode ter até ${REASON_MAX} caracteres.`);
  }
  return reason;
}

export const FEEDBACK_STATUSES = ['NEW', 'READ', 'RESOLVED'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export function validateFeedbackStatus(value: unknown): FeedbackStatus {
  if (!FEEDBACK_STATUSES.includes(value as FeedbackStatus)) {
    throw new Error('Situação inválida.');
  }
  return value as FeedbackStatus;
}

export const REPORT_OUTCOMES = ['DISMISSED', 'AUTHOR_SUSPENDED'] as const;
export type ReportOutcome = (typeof REPORT_OUTCOMES)[number];

export function validateReportOutcome(value: unknown): ReportOutcome {
  if (!REPORT_OUTCOMES.includes(value as ReportOutcome)) {
    throw new Error('Decisão inválida.');
  }
  return value as ReportOutcome;
}

export interface Page {
  page: number;
  pageSize: number;
  offset: number;
}

/** Paginação segura: números inválidos viram o padrão e o tamanho nunca passa do máximo. */
export function readPage(input: { page?: unknown; pageSize?: unknown }): Page {
  const number = (value: unknown, fallback: number) => {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
  };
  const page = number(input.page, 1);
  const pageSize = Math.min(
    number(input.pageSize, ADMIN_PAGE_SIZE_DEFAULT),
    ADMIN_PAGE_SIZE_MAX,
  );
  return { page, pageSize, offset: (page - 1) * pageSize };
}

/** Texto de busca limpo: sem curingas do LIKE e com tamanho limitado. */
export function cleanSearch(value: unknown): string {
  return typeof value === 'string'
    ? value
        .trim()
        .replace(/[%_\\]/g, '')
        .slice(0, 80)
    : '';
}
