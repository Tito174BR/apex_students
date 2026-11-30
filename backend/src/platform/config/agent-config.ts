export interface AgentConfig {
  ragBaseUrl: string;
  ragInternalToken: string;
  identitySecret: string;
  identityIssuer: string;
  identityAudience: string;
  identityTtlSeconds: number;
  timeoutMs: number;
}

export function loadAgentConfig(
  env: NodeJS.ProcessEnv = process.env,
): AgentConfig | null {
  const ragBaseUrl = env.RAG_BASE_URL?.trim();
  if (!ragBaseUrl) return null;
  const url = new URL(ragBaseUrl);
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new Error('RAG_BASE_URL must use http or https');
  if (/\/v\d+\/?$/i.test(url.pathname))
    throw new Error('RAG_BASE_URL must not include an API version path');
  const ragInternalToken = required(
    env.RAG_INTERNAL_TOKEN,
    'RAG_INTERNAL_TOKEN',
  );
  const identitySecret = required(
    env.AGENT_IDENTITY_SECRET,
    'AGENT_IDENTITY_SECRET',
  );
  if (Buffer.byteLength(identitySecret) < 32)
    throw new Error('AGENT_IDENTITY_SECRET must have at least 32 bytes');
  const identityTtlSeconds = integer(
    env.AGENT_IDENTITY_TTL_SECONDS,
    120,
    30,
    300,
  );
  const timeoutMs = integer(env.RAG_TIMEOUT_MS, 330_000, 1_000, 360_000);
  return {
    ragBaseUrl: url.toString().replace(/\/$/, ''),
    ragInternalToken,
    identitySecret,
    identityIssuer: env.AGENT_IDENTITY_ISSUER?.trim() || 'apex-backend',
    identityAudience: env.AGENT_IDENTITY_AUDIENCE?.trim() || 'apex-rag',
    identityTtlSeconds,
    timeoutMs,
  };
}
function required(value: string | undefined, name: string): string {
  const normalized = value?.trim();
  if (!normalized) throw new Error(`${name} is required`);
  return normalized;
}
function integer(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max)
    throw new Error('invalid Agent Core numeric configuration');
  return parsed;
}
