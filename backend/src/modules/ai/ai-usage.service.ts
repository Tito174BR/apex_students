import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  AI_USAGE_REPOSITORY,
  type AiUsageEvent,
  type AiUsageRepository,
} from '../../core/ports/ai-usage-repository.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import {
  adminOverageCrossed,
  evaluateAiQuota,
  type AiOperation,
  type AiQuotaStatus,
} from '../../core/subscription/ai-usage-quota.js';
import {
  billedTokens,
  catalogModel,
  estimatedCostUsd,
} from '../../core/ai/model-catalog.js';
import { loadAiConfig } from '../../platform/config/ai-config.js';

export class AiQuotaExceededException extends HttpException {
  constructor(readonly quota: AiQuotaStatus) {
    super(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: 'AI_QUOTA_EXCEEDED',
        reason: quota.blockedReason,
        message:
          quota.blockedReason === 'DAILY_QUESTIONS'
            ? 'Você atingiu o limite de perguntas de hoje.'
            : quota.blockedReason === 'DAILY_ASSIST'
              ? 'Você atingiu o limite diário do apoio da página Aprender.'
              : quota.blockedReason === 'ATTACHMENT_TOKENS'
                ? 'O anexo é maior que os tokens de IA que restam no mês. Remova o anexo ou envie um arquivo menor.'
                : 'Você usou todos os tokens de IA do mês.',
        quota,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

/**
 * Cota de IA por conta (BR-AI-003/004). A regra mora em
 * `core/subscription/ai-usage-quota`; este serviço só lê o consumo, consulta a
 * regra e registra o que o provedor informou.
 */
@Injectable()
export class AiUsageService {
  private readonly logger = new Logger(AiUsageService.name);

  constructor(
    @Inject(AI_USAGE_REPOSITORY)
    private readonly repository: AiUsageRepository | null,
  ) {}

  private readonly primary = loadAiConfig().primary;

  /** Sem banco não há consumo para medir: a cota fica desligada (dev sem DATABASE_URL). */
  async status(
    account: AuthAccount,
    operation: AiOperation = 'tutor.chat',
  ): Promise<AiQuotaStatus> {
    const counters = this.repository
      ? await this.repository.counters(account.id, account.role)
      : { tokensThisMonth: 0, questionsToday: 0, assistToday: 0 };
    return evaluateAiQuota(account.plan, counters, operation, account.role);
  }

  async assertAllowed(
    account: AuthAccount,
    operation: AiOperation = 'tutor.chat',
  ): Promise<AiQuotaStatus> {
    const status = await this.status(account, operation);
    if (!status.allowed) throw new AiQuotaExceededException(status);
    return status;
  }

  async reserve(
    account: AuthAccount,
    operation: AiOperation = 'tutor.chat',
  ): Promise<{ id: number | null; before: AiQuotaStatus }> {
    if (!this.repository) {
      return { id: null, before: await this.assertAllowed(account, operation) };
    }
    const reserved = await this.repository.reserve(
      account.id,
      operation,
      (counters) =>
        evaluateAiQuota(account.plan, counters, operation, account.role)
          .allowed,
    );
    const before = evaluateAiQuota(
      account.plan,
      reserved.counters,
      operation,
      account.role,
    );
    if (reserved.id === null) throw new AiQuotaExceededException(before);
    return { id: reserved.id, before };
  }

  async release(
    account: AuthAccount,
    reservation: { id: number | null },
    errorCode = 'PROVIDER_ERROR',
  ): Promise<void> {
    if (reservation.id === null) return;
    try {
      await this.repository?.release(account.id, reservation.id, errorCode);
    } catch (error) {
      this.logger.error(
        `falha ao liberar reserva de IA: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
      );
    }
  }

  /**
   * A resposta já foi gerada (e, no chat, salva): falha ao registrar o uso não a
   * descarta. Devolve a cota atualizada para a interface mostrar o novo percentual.
   */
  async record(
    account: AuthAccount,
    reservation: { id: number | null; before: AiQuotaStatus },
    usage: Omit<AiUsageEvent, 'provider' | 'billedTokens' | 'estimatedCostUsd'>,
  ): Promise<AiQuotaStatus> {
    const billed = billedTokens(
      usage.model,
      usage.promptTokens + usage.completionTokens,
    );
    const event: AiUsageEvent = {
      ...usage,
      // O id do modelo que respondeu identifica o provedor (ids únicos no catálogo).
      provider: catalogModel(usage.model)?.provider ?? this.primary,
      billedTokens: billed,
      estimatedCostUsd: estimatedCostUsd(
        usage.model,
        usage.promptTokens,
        usage.completionTokens,
      ),
    };
    try {
      if (reservation.id === null) {
        await this.repository?.record(account.id, event);
      } else {
        await this.repository?.finalize(account.id, reservation.id, event);
      }
    } catch (error) {
      this.logger.error(
        `falha ao registrar uso de IA: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
      );
    }
    const after = evaluateAiQuota(
      account.plan,
      {
        tokensThisMonth: reservation.before.tokens.used + billed,
        questionsToday:
          reservation.before.questions.usedToday +
          (event.operation === 'tutor.chat' ? 1 : 0),
        assistToday:
          reservation.before.assist.usedToday +
          (event.operation === 'learning.assist' ? 1 : 0),
      },
      event.operation,
      account.role,
    );
    // ADMIN não tem limite, mas a equipe acompanha quanto já passou da cota do Apex.
    const crossed = after.unlimited
      ? adminOverageCrossed(
          reservation.before.tokens.percent,
          after.tokens.percent,
        )
      : null;
    if (crossed !== null)
      this.logger.warn(
        `conta ADMIN passou de ${crossed}% da cota mensal do Apex (${after.tokens.used} de ${after.tokens.limit} tokens)`,
      );
    return after;
  }
}
