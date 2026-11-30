import { Logger } from '@nestjs/common';
import { InferenceGate } from '../../core/ai/inference-gate.js';
import {
  catalogModel,
  deprioritizeCoolingDown,
  modelCandidates,
  type AiProviderName,
} from '../../core/ai/model-catalog.js';
import type {
  AiChatRequest,
  AiChatResponse,
  AiModel,
  AiProvider,
} from '../../core/ports/ai-provider.js';
import type { AiConfig } from '../../platform/config/ai-config.js';
import {
  AiProviderHttpError,
  OpenAiCompatibleClient,
} from './openai-compatible.client.js';

/** Teto de tentativas por pedido: nunca fica tentando para sempre. */
export const MAX_ATTEMPTS = 3;

/**
 * Única porta de IA da aplicação (BR-AI-010): escolhe provedor por modelo,
 * aplica cooldown, troca de provedor só antes do primeiro byte e respeita a
 * fila de concorrência. Novo provedor = entrada no catálogo + config.
 */
export class AiProviderRouter implements AiProvider {
  private readonly logger = new Logger(AiProviderRouter.name);
  // shortcut: cooldown em memória por réplica; com várias réplicas cada uma aprende sozinha. Trocar por storage compartilhado junto com o throttler.
  private readonly coolUntil = new Map<string, number>();

  constructor(
    private readonly config: AiConfig,
    private readonly clients: ReadonlyMap<
      AiProviderName,
      OpenAiCompatibleClient
    >,
    private readonly gate: InferenceGate = gateFromEnvironment(),
    private readonly now: () => number = Date.now,
  ) {}

  static fromConfig(
    config: AiConfig,
    fetcher: typeof fetch = fetch,
  ): AiProviderRouter {
    return new AiProviderRouter(
      config,
      new Map(
        config.providers.map((provider) => [
          provider.name,
          new OpenAiCompatibleClient(provider, config.timeoutMs, fetcher),
        ]),
      ),
    );
  }

  async health(): Promise<boolean> {
    try {
      return (await this.listModels()).length > 0;
    } catch {
      return false;
    }
  }

  /** União dos modelos de todos os provedores que responderem. */
  async listModels(): Promise<AiModel[]> {
    if (!this.clients.size)
      throw new Error('nenhum provedor de IA configurado');
    const results = await Promise.allSettled(
      [...this.clients.values()].map((client) => client.listModels()),
    );
    const ok = results.filter((r) => r.status === 'fulfilled');
    if (!ok.length) throw (results[0] as PromiseRejectedResult).reason;
    return ok.flatMap((r) => r.value);
  }

  coolingDown(): Set<string> {
    const now = this.now();
    return new Set(
      [...this.coolUntil]
        .filter(([, until]) => until > now)
        .map(([name]) => name),
    );
  }

  chat(input: AiChatRequest): Promise<AiChatResponse> {
    return this.gate.run(() => this.chatInSlot(input));
  }

  private async chatInSlot(input: AiChatRequest): Promise<AiChatResponse> {
    const wanted = input.models?.length ? input.models : this.defaultModels();
    const attempts = deprioritizeCoolingDown(wanted, this.coolingDown())
      .filter((model) => this.clientFor(model))
      .slice(0, MAX_ATTEMPTS);
    if (!attempts.length) {
      throw new Error(
        'nenhum provedor de IA configurado para os modelos pedidos',
      );
    }

    let lastError: unknown;
    for (const [index, model] of attempts.entries()) {
      const client = this.clientFor(model)!;
      try {
        const response = await client.chat(model, input);
        this.logger.log(
          `respondido por ${client.name}/${model} na tentativa ${index + 1}`,
        );
        return response;
      } catch (error) {
        lastError = error;
        // Erro do pedido (4xx) ou falha no meio do stream: não repete, evita cobrança dupla.
        if (!(error instanceof AiProviderHttpError) || !error.retryable) break;
        if (error.providerDown) {
          this.coolUntil.set(
            client.name,
            this.now() + (error.retryAfterMs ?? this.config.cooldownMs),
          );
        }
        this.logger.warn(
          `${client.name}/${model} indisponível (${error.status}); tentando o próximo`,
        );
      }
    }
    throw lastError;
  }

  /** Fluxos internos (diagnóstico, apoio) não têm plano: ficam nos modelos de todos os planos. */
  private defaultModels(): string[] {
    const ids = modelCandidates({
      plan: 'free',
      available: null,
      message: '',
      strategy: this.config.strategy,
      primary: this.config.primary,
      defaultModel: this.config.model,
    });
    return [this.config.model, ...ids.filter((id) => id !== this.config.model)];
  }

  private clientFor(model: string): OpenAiCompatibleClient | undefined {
    const provider = catalogModel(model)?.provider ?? this.config.primary;
    return this.clients.get(provider);
  }
}

function gateFromEnvironment(): InferenceGate {
  return new InferenceGate(
    integer(process.env.AI_MAX_CONCURRENCY, 1, 1, 8),
    integer(process.env.AI_MAX_QUEUE, 8, 0, 100),
    integer(process.env.AI_QUEUE_WAIT_MS, 330_000, 1_000, 900_000),
  );
}

function integer(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max)
    throw new Error('invalid AI inference queue configuration');
  return parsed;
}
