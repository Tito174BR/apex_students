export interface AiConfig {
  provider: string;
  baseUrl: string;
  apiKey?: string;
  model: string;
  timeoutMs: number;
}

export function loadAiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  return {
    provider: env.AI_PROVIDER?.trim() || 'apex',
    baseUrl: normalizeBaseUrl(
      env.AI_BASE_URL || 'https://api-llm.mvtech.dev.br/v1',
    ),
    apiKey: env.AI_API_KEY?.trim() || undefined,
    model: env.AI_MODEL?.trim() || 'apex-qwen',
    timeoutMs: positiveInteger(env.AI_TIMEOUT_MS, 45_000),
  };
}

function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
