import {
  ForbiddenException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { ImageModerator } from '../../core/ports/image-moderator.js';
import type {
  SocialRepository,
  SocialStore,
} from '../../core/ports/social-repository.js';
import type { ModerationScores } from '../../core/social/image-moderation.js';
import { DEFAULT_THRESHOLDS } from '../../core/social/image-moderation.js';
import type { SafetyEvent } from '../../core/social/message-safety.js';
import { SocialService } from './social.service.js';

const ME = '00000000-0000-4000-8000-000000000001';
const account = {
  id: ME,
  role: 'STUDENT',
  name: 'Eu',
  username: 'eu',
  discriminator: '0001',
} as never;
const IMAGE = `data:image/png;base64,${Buffer.from('imagem').toString('base64')}`;
const body = {
  headline: '',
  bio: '',
  links: [],
  visibility: 'public',
  cover: 'theme',
  avatarUrl: IMAGE,
};

function setup(options: {
  scores?: ModerationScores | Error;
  priorStrikes?: number;
}) {
  const events: SafetyEvent[] = Array.from(
    { length: options.priorStrikes ?? 0 },
    () => ({
      kind: 'IMAGE_STRIKE' as const,
      createdAt: new Date().toISOString(),
    }),
  );
  const updateProfile = vi.fn(async () => undefined);
  const deductRankPoints = vi.fn(async () => undefined);
  const recordSafetyEvent = vi.fn(
    async (input: { kind: SafetyEvent['kind'] }) => {
      events.push({ kind: input.kind, createdAt: new Date().toISOString() });
    },
  );
  const store = {
    viewerId: ME,
    upsertProfile: async () => undefined,
    updateProfile,
    deductRankPoints,
    recordSafetyEvent,
    safetyEvents: async () => events,
    profiles: async () => [
      {
        userId: ME,
        name: 'Eu',
        username: 'eu',
        discriminator: '0001',
        headline: '',
        bio: '',
        links: [],
        visibility: 'public',
        coverPreset: 'theme',
        avatarUrl: null,
        coverUrl: null,
        goals: [],
        rankPoints: 500,
        lastSeenAt: null,
        myFollow: null,
        followsMe: false,
        followersCount: 0,
        followingCount: 0,
        isBeta: false,
        isFounder: false,
        riskLevel: 'NONE',
      },
    ],
  } as unknown as SocialStore;
  const repository: SocialRepository = { run: (_a, op) => op(store) };
  const classify = vi.fn(async () => {
    if (options.scores instanceof Error) throw options.scores;
    return options.scores ?? { sexual: 0.01, violence: 0.01 };
  });
  const moderator: ImageModerator = { classify };
  const suspendAccount = vi.fn(async () => undefined);
  const social = new SocialService(repository, null, {
    moderator,
    thresholds: DEFAULT_THRESHOLDS,
    suspendAccount,
  });
  return {
    social,
    updateProfile,
    deductRankPoints,
    recordSafetyEvent,
    suspendAccount,
    classify,
  };
}

describe('moderação de imagens no servidor', () => {
  it('imagem comum é salva', async () => {
    const t = setup({});
    await t.social.updateProfile(account, body);
    expect(t.classify).toHaveBeenCalledTimes(1);
    expect(t.updateProfile).toHaveBeenCalledTimes(1);
  });

  it('com dúvida do modelo recusa sem punir e sem registrar ocorrência', async () => {
    const t = setup({ scores: { sexual: 0.8, violence: 0 } });
    await expect(t.social.updateProfile(account, body)).rejects.toMatchObject({
      response: { code: 'IMAGE_REJECTED' },
    });
    expect(t.updateProfile).not.toHaveBeenCalled();
    expect(t.recordSafetyEvent).not.toHaveBeenCalled();
    expect(t.deductRankPoints).not.toHaveBeenCalled();
  });

  it('1ª tentativa com certeza alta: bloqueia, registra e só avisa', async () => {
    const t = setup({ scores: { sexual: 0.99, violence: 0 } });
    await expect(t.social.updateProfile(account, body)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(t.recordSafetyEvent).toHaveBeenCalledWith({ kind: 'IMAGE_STRIKE' });
    expect(t.deductRankPoints).not.toHaveBeenCalled();
    expect(t.updateProfile).not.toHaveBeenCalled();
  });

  it('2ª tentativa tira 50 pontos e avisa quanto perdeu', async () => {
    const t = setup({ scores: { sexual: 0, violence: 0.99 }, priorStrikes: 1 });
    await expect(t.social.updateProfile(account, body)).rejects.toMatchObject({
      response: { code: 'IMAGE_BLOCKED', strikes: 2 },
    });
    expect(t.deductRankPoints).toHaveBeenCalledWith(50);
  });

  it('3ª tira 150 pontos', async () => {
    const t = setup({ scores: { sexual: 0.99, violence: 0 }, priorStrikes: 2 });
    await expect(t.social.updateProfile(account, body)).rejects.toBeDefined();
    expect(t.deductRankPoints).toHaveBeenCalledWith(150);
    expect(t.suspendAccount).not.toHaveBeenCalled();
  });

  it('4ª tira 300 pontos e ainda não bane', async () => {
    const t = setup({ scores: { sexual: 0.99, violence: 0 }, priorStrikes: 3 });
    await expect(t.social.updateProfile(account, body)).rejects.toBeDefined();
    expect(t.deductRankPoints).toHaveBeenCalledWith(300);
    expect(t.suspendAccount).not.toHaveBeenCalled();
  });

  it('5ª tentativa em 30 dias suspende a conta', async () => {
    const t = setup({ scores: { sexual: 0.99, violence: 0 }, priorStrikes: 4 });
    await expect(t.social.updateProfile(account, body)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(t.suspendAccount).toHaveBeenCalledWith(
      ME,
      expect.stringContaining('imagem proibida'),
    );
  });

  it('se o filtro falhar, não libera: responde 503', async () => {
    const t = setup({ scores: new Error('modelo não carregou') });
    await expect(t.social.updateProfile(account, body)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(t.updateProfile).not.toHaveBeenCalled();
  });

  it('não classifica quando não há imagem nova (null remove)', async () => {
    const t = setup({});
    await t.social.updateProfile(account, { ...body, avatarUrl: null });
    expect(t.classify).not.toHaveBeenCalled();
    expect(t.updateProfile).toHaveBeenCalledTimes(1);
  });

  it('classifica foto e capa, e para na primeira proibida', async () => {
    const t = setup({});
    await t.social.updateProfile(account, { ...body, coverUrl: IMAGE });
    expect(t.classify).toHaveBeenCalledTimes(2);
  });

  it('sem moderador configurado (dev) segue sem checar', async () => {
    const repository: SocialRepository = {
      run: (_a, op) =>
        op({
          viewerId: ME,
          upsertProfile: async () => undefined,
          updateProfile: async () => undefined,
          profiles: async () => [
            {
              userId: ME,
              name: 'Eu',
              username: 'eu',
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
            },
          ],
        } as unknown as SocialStore),
    };
    await expect(
      new SocialService(repository).updateProfile(account, body),
    ).resolves.toMatchObject({
      ok: true,
    });
  });
});
