import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type {
  ObjectStorage,
  StoredObject,
} from '../../core/ports/object-storage.js';
import type { ObjectStorageConfig } from '../../platform/config/object-storage-config.js';

interface S3Sender {
  send(command: unknown): Promise<unknown>;
}

export class S3ObjectStorage implements ObjectStorage {
  private bucketReady: Promise<void> | null = null;

  constructor(
    private readonly config: ObjectStorageConfig,
    private readonly client: S3Sender = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      forcePathStyle: config.forcePathStyle,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    }),
  ) {}

  async put(
    key: string,
    body: Uint8Array,
    contentType: string,
  ): Promise<StoredObject> {
    const safeKey = objectKey(key);
    if (!contentType.trim()) throw new Error('content type is required');
    await this.ensureBucket();
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: safeKey,
        Body: body,
        ContentType: contentType,
      }),
    );
    return { key: safeKey, contentType, size: body.byteLength };
  }

  async get(key: string): Promise<Uint8Array | null> {
    const safeKey = objectKey(key);
    await this.ensureBucket();
    try {
      const result = (await this.client.send(
        new GetObjectCommand({ Bucket: this.config.bucket, Key: safeKey }),
      )) as {
        Body?: { transformToByteArray?: () => Promise<Uint8Array> };
      };
      if (!result.Body?.transformToByteArray) return null;
      return result.Body.transformToByteArray();
    } catch (error) {
      if (isMissingObject(error)) return null;
      throw error;
    }
  }

  async remove(key: string): Promise<void> {
    const safeKey = objectKey(key);
    await this.ensureBucket();
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.config.bucket, Key: safeKey }),
    );
  }

  private ensureBucket(): Promise<void> {
    this.bucketReady ??= this.checkOrCreateBucket();
    return this.bucketReady;
  }

  private async checkOrCreateBucket(): Promise<void> {
    try {
      await this.client.send(
        new HeadBucketCommand({ Bucket: this.config.bucket }),
      );
    } catch (error) {
      if (!this.config.autoCreateBucket || !isMissingObject(error)) throw error;
      await this.client.send(
        new CreateBucketCommand({ Bucket: this.config.bucket }),
      );
    }
  }
}

function objectKey(value: string): string {
  const key = value.trim();
  if (
    !key ||
    key.length > 1_024 ||
    key.startsWith('/') ||
    key.includes('\\') ||
    key.includes('\0') ||
    key.split('/').some((part) => !part || part === '.' || part === '..')
  ) {
    throw new Error('invalid object key');
  }
  return key;
}

function isMissingObject(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const value = error as {
    name?: unknown;
    $metadata?: { httpStatusCode?: unknown };
  };
  return (
    value.name === 'NoSuchKey' ||
    value.name === 'NotFound' ||
    value.$metadata?.httpStatusCode === 404
  );
}
