import {
  AI_PROVIDERS,
  ROUTING_STRATEGIES,
  type AiProviderName,
  type RoutingStrategy,
} from '../../core/ai/model-catalog.js';

export interface AiProviderConfig {
  name: AiProviderName;
  baseUrl: string;
  apiKey: string;
  /** Campos fixos do corpo do provedor (ex.: DeepSeek sem modo thinking). */
  extraBody?: Record<string, unknown>;
}

export interface AiConfig {
  /** `multi`, `groq` ou `deepseek`. */
  provider: string;
  strategy: RoutingStrategy;
  primary: AiProviderName;
  /** Somente provedores com chave configurada. */
  providers: AiProviderConfig[];
  model: string;
  timeoutMs: number;
  cooldownMs: number;
}

const DEFAULT_BASE_URL: Record<AiProviderName, string> = {
  groq: 'https://api.groq.com/openai/v1',
  deepseek: 'https://api.deepseek.com/v1',
};

// O tutor precisa de resposta direta; o modo thinking do DeepSeek gasta tokens de raciocínio.
const EXTRA_BODY: Partial<Record<AiProviderName, Record<string, unknown>>> = {
  deepseek: { thinking: { type: 'disabled' } },
};

export function loadAiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  const provider = env.AI_PROVIDER?.trim() || 'multi';
  if (provider !== 'multi' && !isProvider(provider)) {
    throw new Error(
      `AI_PROVIDER inválido: use multi, ${AI_PROVIDERS.join(' ou ')}`,
    );
  }
  const strategy = (env.AI_ROUTING_STRATEGY?.trim() ||
    'automatic') as RoutingStrategy;
  if (!ROUTING_STRATEGIES.includes(strategy)) {
    throw new Error(
      `AI_ROUTING_STRATEGY inválido: use ${ROUTING_STRATEGIES.join(', ')}`,
    );
  }
  const primary = env.AI_PRIMARY_PROVIDER?.trim() || 'groq';
  if (!isProvider(primary)) {
    throw new Error(
      `AI_PRIMARY_PROVIDER inválido: use ${AI_PROVIDERS.join(' ou ')}`,
    );
  }

  // Compatibilidade: AI_BASE_URL/AI_API_KEY antigos valem para o provedor do host informado.
  const legacyUrl = env.AI_BASE_URL?.trim() ?? '';
  const legacyKey = env.AI_API_KEY?.trim() ?? '';
  const legacyFor = (name: AiProviderName) =>
    legacyUrl
      ? legacyUrl.includes(new URL(DEFAULT_BASE_URL[name]).host)
      : name === 'groq';

  const providers = AI_PROVIDERS.filter(
    (name) => provider === 'multi' || provider === name,
  ).flatMap((name): AiProviderConfig[] => {
    const prefix = name.toUpperCase();
    const apiKey =
      env[`${prefix}_API_KEY`]?.trim() || (legacyFor(name) ? legacyKey : '');
    if (!apiKey) return [];
    const baseUrl =
      env[`${prefix}_BASE_URL`]?.trim() ||
      (legacyFor(name) && legacyUrl) ||
      DEFAULT_BASE_URL[name];
    return [
      {
        name,
        baseUrl: baseUrl.replace(/\/+$/, ''),
        apiKey,
        ...(EXTRA_BODY[name] ? { extraBody: EXTRA_BODY[name] } : {}),
      },
    ];
  });

  return {
    provider,
    strategy,
    primary,
    providers,
    model: env.AI_MODEL?.trim() || 'openai/gpt-oss-20b',
    timeoutMs: positiveInteger(env.AI_TIMEOUT_MS, 60_000),
    cooldownMs: positiveInteger(env.AI_PROVIDER_COOLDOWN_MS, 60_000),
  };
}

function isProvider(value: string): value is AiProviderName {
  return (AI_PROVIDERS as readonly string[]).includes(value);
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
