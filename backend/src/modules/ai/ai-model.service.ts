import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  AUTO_MODEL,
  AiModelNotAllowedError,
  modelCandidates,
  selectableModels,
} from '../../core/ai/model-catalog.js';
import { AI_PROVIDER, type AiProvider } from '../../core/ports/ai-provider.js';
import { loadAiConfig } from '../../platform/config/ai-config.js';
import type { SubscriptionPlan } from '../../core/subscription/plan-catalog.js';

const AVAILABILITY_TTL_MS = 5 * 60_000;

/** Junta o catálogo do plano (Core) com o que o provedor tem no ar agora. */
@Injectable()
export class AiModelService {
  private readonly logger = new Logger(AiModelService.name);
  // shortcut: cache por réplica; com várias réplicas cada uma consulta o provedor a cada 5 min.
  private cache: { at: number; ids: ReadonlySet<string> | null } | null = null;
  private readonly config = loadAiConfig();
  // shortcut: contador do round-robin por réplica; alterna por réplica, não globalmente.
  private turn = 0;

  constructor(@Inject(AI_PROVIDER) private readonly provider: AiProvider) {}

  async catalog(plan: SubscriptionPlan) {
    const models = selectableModels(plan, await this.available());
    return {
      default: AUTO_MODEL,
      models: models.map(
        ({
          id,
          provider,
          label,
          description,
          tier,
          creditMultiplier,
          contextWindow,
        }) => ({
          id,
          provider,
          label,
          description,
          tier,
          creditMultiplier,
          contextWindow,
        }),
      ),
    };
  }

  /** Lança 400 `AI_MODEL_NOT_ALLOWED` antes de reservar cota. */
  async candidates(
    plan: SubscriptionPlan,
    requested: string | undefined,
    message: string,
  ): Promise<string[]> {
    const available = await this.available();
    try {
      return modelCandidates({
        plan,
        requested,
        available,
        message,
        strategy: this.config.strategy,
        turn: this.turn++,
        primary: this.config.primary,
        defaultModel: this.config.model,
      });
    } catch (error) {
      if (error instanceof AiModelNotAllowedError) {
        throw new BadRequestException({
          code: 'AI_MODEL_NOT_ALLOWED',
          message: 'Este modelo não está disponível no seu plano.',
        });
      }
      throw error;
    }
  }

  private async available(): Promise<ReadonlySet<string> | null> {
    if (this.cache && Date.now() - this.cache.at < AVAILABILITY_TTL_MS) {
      return this.cache.ids;
    }
    let ids: ReadonlySet<string> | null = null;
    try {
      ids = new Set((await this.provider.listModels()).map((m) => m.id));
    } catch (error) {
      // Sem a lista, não esconde nada: o fallback do provedor cobre modelo fora do ar.
      this.logger.warn(
        `lista de modelos indisponível: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
      );
    }
    this.cache = { at: Date.now(), ids };
    return ids;
  }
}

/** Validação do campo `model` do corpo; ausente = automático. */
export function optionalModel(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || !value.trim() || value.length > 100) {
    throw new BadRequestException('model must be a model id or "auto"');
  }
  return value.trim();
}
