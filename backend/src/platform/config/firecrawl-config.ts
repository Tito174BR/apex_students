export interface FirecrawlConfig {
  baseUrl: string;
  apiKey: string;
  timeoutMs: number;
  maxCharacters: number;
}

export function loadFirecrawlConfig(
  env: NodeJS.ProcessEnv = process.env,
): FirecrawlConfig | null {
  if (env.FIRECRAWL_ENABLED?.trim().toLowerCase() !== 'true') return null;
  const apiKey = env.FIRECRAWL_API_KEY?.trim();
  if (!apiKey) throw new Error('FIRECRAWL_API_KEY is required when enabled');
  const url = new URL(
    env.FIRECRAWL_API_BASE_URL?.trim() || 'https://api.firecrawl.dev',
  );
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') {
    throw new Error('FIRECRAWL_API_BASE_URL must use https');
  }
  return {
    baseUrl: url.toString().replace(/\/$/, ''),
    apiKey,
    timeoutMs: integer(env.FIRECRAWL_TIMEOUT_MS, 60_000, 1_000, 120_000),
    maxCharacters: integer(
      env.FIRECRAWL_MAX_CHARACTERS,
      2_000_000,
      10_000,
      5_000_000,
    ),
  };
}

function integer(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(
      `Firecrawl numeric configuration must be between ${min} and ${max}`,
    );
  }
  return parsed;
}
