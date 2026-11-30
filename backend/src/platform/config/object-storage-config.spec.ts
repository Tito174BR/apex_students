import { describe, expect, it } from 'vitest';
import { loadObjectStorageConfig } from './object-storage-config.js';

describe('loadObjectStorageConfig', () => {
  it('stays disabled when no endpoint is configured', () => {
    expect(loadObjectStorageConfig({})).toBeNull();
  });

  it('loads the same S3 contract for RustFS or MinIO endpoints', () => {
    expect(
      loadObjectStorageConfig({
        OBJECT_STORAGE_ENDPOINT: 'http://rustfs:9000',
        OBJECT_STORAGE_ACCESS_KEY: 'student',
        OBJECT_STORAGE_SECRET_KEY: 'secret',
        OBJECT_STORAGE_BUCKET: 'kairya-content',
      }),
    ).toMatchObject({
      endpoint: 'http://rustfs:9000',
      region: 'us-east-1',
      forcePathStyle: true,
      autoCreateBucket: false,
    });
  });

  it('rejects incomplete credentials and invalid buckets', () => {
    expect(() =>
      loadObjectStorageConfig({
        OBJECT_STORAGE_ENDPOINT: 'http://minio:9000',
      }),
    ).toThrow('access key');
    expect(() =>
      loadObjectStorageConfig({
        OBJECT_STORAGE_ENDPOINT: 'http://minio:9000',
        OBJECT_STORAGE_ACCESS_KEY: 'key',
        OBJECT_STORAGE_SECRET_KEY: 'secret',
        OBJECT_STORAGE_BUCKET: '../unsafe',
      }),
    ).toThrow(/bucket/i);
  });
});
