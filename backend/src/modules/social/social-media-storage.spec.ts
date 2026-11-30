import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { ObjectStorage } from '../../core/ports/object-storage.js';
import type {
  ProfileRow,
  SocialRepository,
  SocialStore,
} from '../../core/ports/social-repository.js';
import { SocialService } from './social.service.js';

const USER = '00000000-0000-4000-8000-000000000001';
const account = {
  id: USER,
  role: 'STUDENT',
  name: 'Ana',
  username: 'ana',
  discriminator: '0001',
} as const;
const IMAGE = `data:image/png;base64,${Buffer.from('image-bytes').toString('base64')}`;

function profile(extra: Partial<ProfileRow> = {}): ProfileRow {
  return {
    userId: USER,
    name: 'Ana',
    username: 'ana',
    discriminator: '0001',
    headline: '',
    bio: '',
    links: [],
    visibility: 'public',
    coverPreset: 'theme',
    avatarUrl: null,
    coverUrl: null,
    goals: [],
    rankPoints: 0,
    lastSeenAt: null,
    myFollow: null,
    followsMe: false,
    followersCount: 0,
    followingCount: 0,
    isBeta: false,
    isFounder: false,
    riskLevel: 'NONE',
    ...extra,
  };
}

describe('SocialService profile media storage', () => {
  it('grava bytes no object storage e persiste apenas URL no PostgreSQL', async () => {
    let row = profile({
      avatarUrl:
        '/api/v1/social/media/00000000-0000-4000-8000-000000000099.png',
    });
    const updateProfile = vi.fn(async (update) => {
      row = profile({ ...row, ...update });
    });
    const store = {
      upsertProfile: vi.fn(),
      profiles: vi.fn(async () => [row]),
      updateProfile,
    } as unknown as SocialStore;
    const repository: SocialRepository = { run: (_account, op) => op(store) };
    const put = vi.fn(
      async (key: string, body: Uint8Array, contentType: string) => ({
        key,
        contentType,
        size: body.byteLength,
      }),
    );
    const remove = vi.fn(async () => undefined);
    const storage = {
      put,
      remove,
      get: vi.fn(),
    } as unknown as ObjectStorage;
    const service = new SocialService(repository, null, null, storage, false);

    const result = await service.updateProfile(account, {
      headline: '',
      bio: '',
      links: [],
      visibility: 'public',
      cover: 'theme',
      avatarUrl: IMAGE,
    });

    expect(put).toHaveBeenCalledWith(
      expect.stringMatching(/^social\/media\/.*\.png$/),
      expect.any(Uint8Array),
      'image/png',
    );
    expect(updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        avatarUrl: expect.stringMatching(/^\/api\/v1\/social\/media\/.*\.png$/),
      }),
    );
    expect(JSON.stringify(updateProfile.mock.calls)).not.toContain('base64');
    expect(remove).toHaveBeenCalledWith(
      'social/media/00000000-0000-4000-8000-000000000099.png',
    );
    expect(result).toMatchObject({ ok: true });
  });

  it('em produção recusa imagem se o object storage não estiver configurado', async () => {
    const store = {
      upsertProfile: vi.fn(),
      profiles: vi.fn(async () => [profile()]),
      updateProfile: vi.fn(),
    } as unknown as SocialStore;
    const service = new SocialService(
      { run: (_account, op) => op(store) },
      null,
      null,
      null,
      false,
    );

    await expect(
      service.updateProfile(account, {
        headline: '',
        bio: '',
        links: [],
        visibility: 'public',
        cover: 'theme',
        avatarUrl: IMAGE,
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
