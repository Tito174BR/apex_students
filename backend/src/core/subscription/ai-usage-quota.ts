import type { SubscriptionPlan } from './plan-catalog.js';
import { PLAN_CATALOG } from './plan-catalog.js';

/** Percentual de uso a partir do qual o estudante recebe aviso. */
export const AI_QUOTA_WARNING_PERCENT = 80;

export type AiOperation =
  | 'tutor.chat'
  | 'tutor.compact'
  /** Leitura de foto anexada ao chat (BR-AI-015): conta só nos tokens do mês. */
  | 'tutor.attachment'
  | 'learning.assist'
  | 'learning.diagnostic'
  | 'learning.plan';

export interface AiUsageCounters {
  /** Tokens (entrada + saída) consumidos no mês civil de São Paulo. */
  tokensThisMonth: number;
  /** Perguntas ao tutor respondidas hoje (data civil de São Paulo). */
  questionsToday: number;
  /** Usos do apoio da página Aprender hoje. */
  assistToday: number;
}

export type AiQuotaBlockReason =
  | 'DAILY_QUESTIONS'
  | 'DAILY_ASSIST'
  | 'MONTHLY_TOKENS'
  /** O anexo do chat é maior que os tokens que restam no mês (BR-AI-015). */
  | 'ATTACHMENT_TOKENS';

export interface AiQuotaStatus {
  plan: SubscriptionPlan;
  tokens: {
    used: number;
    limit: number;
    remaining: number;
    /** Inteiro de 0 a 100. */
    percent: number;
  };
  questions: {
    usedToday: number;
    /** null = sem limite diário no plano. */
    limitPerDay: number | null;
  };
  assist: {
    usedToday: number;
    limitPerDay: number | null;
  };
  warning: boolean;
  allowed: boolean;
  blockedReason: AiQuotaBlockReason | null;
  /**
   * Conta ADMIN: sem limite (decidido em 2026-11-12). `tokens` mostra o uso contra a cota do
   * Apex, com `percent` passando de 100, para a equipe ver quanto já passou.
   */
  unlimited: boolean;
}

/** Faixas de alerta do uso de ADMIN acima da cota do Apex (100%, 150%, 200%...). */
export const ADMIN_OVERAGE_STEP_PERCENT = 50;

/** A faixa de alerta que este uso atravessou (`null` = nenhuma). */
export function adminOverageCrossed(
  percentBefore: number,
  percentAfter: number,
): number | null {
  if (percentAfter < 100) return null;
  const band = (p: number) =>
    p < 100 ? -1 : Math.floor((p - 100) / ADMIN_OVERAGE_STEP_PERCENT);
  return band(percentAfter) > band(percentBefore)
    ? 100 + band(percentAfter) * ADMIN_OVERAGE_STEP_PERCENT
    : null;
}

/**
 * Decide se a conta pode fazer mais uma pergunta à IA (BR-AI-003/004). A
 * checagem é antes da chamada: uma resposta pode ultrapassar o orçamento em no
 * máximo o tamanho dela, e a próxima pergunta já é bloqueada.
 */
export function evaluateAiQuota(
  plan: SubscriptionPlan,
  usage: AiUsageCounters,
  operation: AiOperation = 'tutor.chat',
  role?: string,
): AiQuotaStatus {
  if (role === 'ADMIN') return adminQuota(usage);
  const limits = PLAN_CATALOG[plan].limits;
  const used = Math.max(0, Math.floor(usage.tokensThisMonth));
  const questionsToday = Math.max(0, Math.floor(usage.questionsToday));
  const assistToday = Math.max(0, Math.floor(usage.assistToday));
  const limit = limits.aiTokensPerMonth;
  const percent = Math.min(100, Math.floor((used * 100) / limit));

  let blockedReason: AiQuotaBlockReason | null = null;
  if (used >= limit) blockedReason = 'MONTHLY_TOKENS';
  else if (
    operation === 'tutor.chat' &&
    limits.aiQuestionsPerDay !== null &&
    questionsToday >= limits.aiQuestionsPerDay
  ) {
    blockedReason = 'DAILY_QUESTIONS';
  } else if (
    operation === 'learning.assist' &&
    limits.learningAssistPerDay !== null &&
    assistToday >= limits.learningAssistPerDay
  ) {
    blockedReason = 'DAILY_ASSIST';
  }

  return {
    plan,
    tokens: { used, limit, remaining: Math.max(0, limit - used), percent },
    questions: {
      usedToday: questionsToday,
      limitPerDay: limits.aiQuestionsPerDay,
    },
    assist: {
      usedToday: assistToday,
      limitPerDay: limits.learningAssistPerDay,
    },
    warning: percent >= AI_QUOTA_WARNING_PERCENT,
    allowed: blockedReason === null,
    blockedReason,
    unlimited: false,
  };
}

/**
 * O anexo vai em toda mensagem da conversa (BR-AI-015): bloqueia antes da chamada
 * quando só ele já passa dos tokens que restam, para não estourar o orçamento do
 * mês nem o limite do provedor. ADMIN não tem limite.
 */
export function withAttachmentLimit(
  status: AiQuotaStatus,
  attachmentTokens: number,
): AiQuotaStatus {
  if (status.unlimited || !status.allowed) return status;
  if (attachmentTokens <= status.tokens.remaining) return status;
  return { ...status, allowed: false, blockedReason: 'ATTACHMENT_TOKENS' };
}

function adminQuota(usage: AiUsageCounters): AiQuotaStatus {
  const limit = PLAN_CATALOG.apex.limits.aiTokensPerMonth;
  const used = Math.max(0, Math.floor(usage.tokensThisMonth));
  return {
    plan: 'apex',
    tokens: {
      used,
      limit,
      remaining: Math.max(0, limit - used),
      percent: Math.floor((used * 100) / limit),
    },
    questions: {
      usedToday: Math.max(0, Math.floor(usage.questionsToday)),
      limitPerDay: null,
    },
    assist: {
      usedToday: Math.max(0, Math.floor(usage.assistToday)),
      limitPerDay: null,
    },
    warning: used >= limit,
    allowed: true,
    blockedReason: null,
    unlimited: true,
  };
}
