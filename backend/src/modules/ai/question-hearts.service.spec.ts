import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { QuestionHeartsRepository } from '../../core/ports/question-hearts-repository.js';
import { heartsStatus } from '../../core/subscription/question-hearts.js';
import {
  HeartsEmptyException,
  QuestionHeartsService,
} from './question-hearts.service.js';

const account = {
  id: '00000000-0000-4000-8000-000000000001',
  role: 'STUDENT',
  plan: 'free',
} as AuthAccount;
const now = new Date('2026-10-24T12:00:00Z');

function repository(overrides: Partial<QuestionHeartsRepository> = {}) {
  return {
    status: vi.fn().mockResolvedValue(heartsStatus('free', null, now)),
    spend: vi.fn().mockResolvedValue({
      ok: true,
      status: heartsStatus('free', { hearts: 2, updatedAt: now }, now),
    }),
    refund: vi.fn().mockResolvedValue(heartsStatus('free', null, now)),
    ...overrides,
  } satisfies QuestionHeartsRepository;
}

describe('QuestionHeartsService', () => {
  it('gasta um coração e devolve o saldo', async () => {
    const service = new QuestionHeartsService(repository());
    const status = await service.spend(account);
    expect(status.hearts).toBe(2);
  });

  it('sem corações lança 429 AI_HEARTS_EMPTY com o horário do próximo', async () => {
    const empty = heartsStatus('free', { hearts: 0, updatedAt: now }, now);
    const service = new QuestionHeartsService(
      repository({
        spend: vi.fn().mockResolvedValue({ ok: false, status: empty }),
      }),
    );
    const error = await service.spend(account).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HeartsEmptyException);
    const exception = error as HeartsEmptyException;
    expect(exception.getStatus()).toBe(429);
    expect(exception.getResponse()).toMatchObject({
      code: 'AI_HEARTS_EMPTY',
      hearts: { hearts: 0, renewsAt: expect.any(String) },
    });
  });

  it('devolve o coração quando a geração falha, sem lançar se o reembolso falhar', async () => {
    const repo = repository();
    await new QuestionHeartsService(repo).refund(account);
    expect(repo.refund).toHaveBeenCalledWith(
      account.id,
      'STUDENT',
      'free',
      expect.any(Date),
    );

    const broken = repository({
      refund: vi.fn().mockRejectedValue(new Error('db')),
    });
    await expect(
      new QuestionHeartsService(broken).refund(account),
    ).resolves.toBeNull();
  });

  it('sem banco a contagem fica desligada', async () => {
    const service = new QuestionHeartsService(null);
    expect((await service.status(account)).hearts).toBe(35);
    expect((await service.spend(account)).hearts).toBe(35);
  });
});
