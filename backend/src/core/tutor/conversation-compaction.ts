// Compactação do contexto do tutor (BR-AI-011). Regra pura: decide quando as
// mensagens que saíram da janela viram resumo e valida o resumo gerado pela IA.
import {
  DEFAULT_WINDOW,
  selectConversationWindow,
  type ConversationTurn,
  type WindowLimits,
} from './conversation-window.js';
import { fitToLimit } from './response-length.js';

/** Mensagens fora da janela, ainda não resumidas, que disparam um novo resumo. */
export const COMPACTION_BATCH = 6;
/** Mesmo limite da constraint `conversations_summary_check` (migration 034). */
export const SUMMARY_MAX_CHARS = 2_000;
/** Teto do trecho enviado para resumir (conversa antiga longa na 1ª compactação). */
export const COMPACTION_INPUT_MAX_CHARS = 12_000;

export interface ConversationSummary {
  content: string;
  /** Quantas mensagens do histórico (desde o início) o resumo cobre. */
  covers: number;
}

export interface CompactionPlan {
  window: ConversationTurn[];
  /** null = não resumir agora. */
  toSummarize: ConversationTurn[] | null;
  /** Cobertura do novo resumo, quando houver. */
  covers: number;
}

export function planCompaction(
  history: readonly ConversationTurn[],
  summary: ConversationSummary | null,
  limits: WindowLimits = DEFAULT_WINDOW,
): CompactionPlan {
  const window = selectConversationWindow(history, limits);
  const outside = history.length - window.length;
  const covered = Math.min(summary?.covers ?? 0, outside);
  if (outside - covered < COMPACTION_BATCH) {
    return { window, toSummarize: null, covers: covered };
  }
  // Mais recentes primeiro; o que já estava fora antes do teto fica só no resumo anterior.
  const toSummarize = selectConversationWindow(
    history.slice(covered, outside),
    {
      maxTurns: outside - covered,
      maxChars: COMPACTION_INPUT_MAX_CHARS,
    },
  );
  return { window, toSummarize, covers: outside };
}

/** Resumo vindo do LLM é dado não confiável: texto não vazio e dentro do limite. */
export function normalizeSummary(text: string): string {
  const content = fitToLimit(text.trim(), SUMMARY_MAX_CHARS).trim();
  if (!content) throw new Error('empty conversation summary');
  return content;
}
