import type { AiUsageCounters } from '../subscription/ai-usage-quota.js';
import type { AiOperation } from '../subscription/ai-usage-quota.js';
import type { AccountRole } from './auth-repository.js';

export interface AiUsageEvent {
  conversationId?: string;
  provider: string;
  model: string;
  operation: AiOperation;
  promptTokens: number;
  completionTokens: number;
  /** Debitado da cota (multiplicador do modelo); ausente = prompt + completion. */
  billedTokens?: number;
  /** Custo estimado do provedor em USD (BR-AI-010); não afeta a cota. */
  estimatedCostUsd?: number | null;
  latencyMs: number;
}

export interface AiUsageRepository {
  /** Consumo do mês e do dia civis de São Paulo, lido sob RLS do próprio usuário. */
  counters(userId: string, role: AccountRole): Promise<AiUsageCounters>;
  /** Reserva a operação sob lock por usuário; `allowed` roda dentro da transação. */
  reserve(
    userId: string,
    operation: AiOperation,
    allowed: (counters: AiUsageCounters) => boolean,
  ): Promise<{ id: number | null; counters: AiUsageCounters }>;
  finalize(
    userId: string,
    reservationId: number,
    event: AiUsageEvent,
  ): Promise<void>;
  release(
    userId: string,
    reservationId: number,
    errorCode: string,
  ): Promise<void>;
  record(userId: string, event: AiUsageEvent): Promise<void>;
}

export const AI_USAGE_REPOSITORY = Symbol('AI_USAGE_REPOSITORY');
