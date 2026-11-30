export interface ObjectStorageConfig {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  forcePathStyle: boolean;
  autoCreateBucket: boolean;
}

export function loadObjectStorageConfig(
  env: NodeJS.ProcessEnv = process.env,
): ObjectStorageConfig | null {
  const endpoint = env.OBJECT_STORAGE_ENDPOINT?.trim();
  if (!endpoint) return null;

  const parsed = new URL(endpoint);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('OBJECT_STORAGE_ENDPOINT must use http or https');
  }
  const accessKeyId = required(env.OBJECT_STORAGE_ACCESS_KEY, 'access key');
  const secretAccessKey = required(env.OBJECT_STORAGE_SECRET_KEY, 'secret key');
  const bucket = required(env.OBJECT_STORAGE_BUCKET, 'bucket');
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) {
    throw new Error('OBJECT_STORAGE_BUCKET is invalid');
  }

  return {
    endpoint: parsed.toString().replace(/\/$/, ''),
    region: env.OBJECT_STORAGE_REGION?.trim() || 'us-east-1',
    accessKeyId,
    secretAccessKey,
    bucket,
    forcePathStyle: env.OBJECT_STORAGE_FORCE_PATH_STYLE !== 'false',
    autoCreateBucket: env.OBJECT_STORAGE_AUTO_CREATE_BUCKET === 'true',
  };
}

function required(value: string | undefined, label: string): string {
  const normalized = value?.trim();
  if (!normalized) throw new Error(`object storage ${label} is required`);
  return normalized;
}
