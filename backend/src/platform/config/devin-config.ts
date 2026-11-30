export type DevinMode = 'normal' | 'fast' | 'lite' | 'ultra' | 'fusion';

export interface DevinConfig {
  baseUrl: string;
  organizationId: string;
  apiKey: string;
  timeoutMs: number;
  mode: DevinMode;
  maxAcuLimit: number;
  repositories: string[];
  securityProfileId: string | null;
}

export function loadDevinConfig(
  env: NodeJS.ProcessEnv = process.env,
): DevinConfig | null {
  if (env.DEVIN_ENABLED?.trim().toLowerCase() !== 'true') return null;

  const organizationId = required(env.DEVIN_ORG_ID, 'DEVIN_ORG_ID');
  if (!/^org-[A-Za-z0-9_-]+$/.test(organizationId)) {
    throw new Error('DEVIN_ORG_ID must start with org-');
  }
  const apiKey = required(env.DEVIN_API_KEY, 'DEVIN_API_KEY');
  if (!apiKey.startsWith('cog_')) {
    throw new Error('DEVIN_API_KEY must be a v3 service-user key');
  }
  const parsed = new URL(
    env.DEVIN_API_BASE_URL?.trim() || 'https://api.devin.ai',
  );
  if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost') {
    throw new Error('DEVIN_API_BASE_URL must use https');
  }
  const mode = (env.DEVIN_MODE?.trim() || 'lite') as DevinMode;
  if (!['normal', 'fast', 'lite', 'ultra', 'fusion'].includes(mode)) {
    throw new Error('invalid DEVIN_MODE');
  }
  return {
    baseUrl: parsed.toString().replace(/\/$/, ''),
    organizationId,
    apiKey,
    timeoutMs: integer(env.DEVIN_TIMEOUT_MS, 30_000, 1_000, 120_000),
    mode,
    maxAcuLimit: integer(env.DEVIN_MAX_ACU_LIMIT, 2, 1, 100),
    repositories: (env.DEVIN_REPOSITORIES ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
    securityProfileId: env.DEVIN_SECURITY_PROFILE_ID?.trim() || null,
  };
}

function required(value: string | undefined, name: string): string {
  const normalized = value?.trim();
  if (!normalized) throw new Error(`${name} is required when Devin is enabled`);
  return normalized;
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
      `Devin numeric configuration must be between ${min} and ${max}`,
    );
  }
  return parsed;
}
