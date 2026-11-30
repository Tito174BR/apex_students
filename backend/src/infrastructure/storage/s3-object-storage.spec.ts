import { describe, expect, it, vi } from 'vitest';
import { S3ObjectStorage } from './s3-object-storage.js';

const config = {
  endpoint: 'http://rustfs:9000',
  region: 'us-east-1',
  accessKeyId: 'key',
  secretAccessKey: 'secret',
  bucket: 'kairya-content',
  forcePathStyle: true,
  autoCreateBucket: false,
};

describe('S3ObjectStorage', () => {
  it('writes through the S3-compatible contract', async () => {
    const send = vi.fn().mockResolvedValue({});
    const storage = new S3ObjectStorage(config, { send });
    await expect(
      storage.put(
        'sources/example.txt',
        new TextEncoder().encode('ok'),
        'text/plain',
      ),
    ).resolves.toEqual({
      key: 'sources/example.txt',
      contentType: 'text/plain',
      size: 2,
    });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('rejects traversal-like object keys before contacting storage', async () => {
    const send = vi.fn();
    const storage = new S3ObjectStorage(config, { send });
    await expect(
      storage.put('../secret', new Uint8Array(), 'text/plain'),
    ).rejects.toThrow('invalid object key');
    expect(send).not.toHaveBeenCalled();
  });

  it('maps missing S3 objects to null', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce({ name: 'NoSuchKey' });
    const storage = new S3ObjectStorage(config, { send });
    await expect(storage.get('missing.txt')).resolves.toBeNull();
  });
});
