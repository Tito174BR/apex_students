import { describe, expect, it, vi } from 'vitest';
import type { AiUsageRepository } from '../../core/ports/ai-usage-repository.js';
import type { AiUsageCounters } from '../../core/subscription/ai-usage-quota.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import {
  AiQuotaExceededException,
  AiUsageService,
} from './ai-usage.service.js';

const free = {
  id: '00000000-0000-4000-8000-000000000001',
  role: 'STUDENT',
  plan: 'free',
} as AuthAccount;

function repository(counters: AiUsageCounters) {
  return {
    counters: vi.fn().mockResolvedValue(counters),
    reserve: vi
      .fn()
      .mockImplementation(
        async (
          _userId: string,
          _operation: string,
          allowed: (value: AiUsageCounters) => boolean,
        ) => ({ id: allowed(counters) ? 42 : null, counters }),
      ),
    finalize: vi.fn().mockResolvedValue(undefined),
    release: vi.fn().mockResolvedValue(undefined),
    record: vi.fn().mockResolvedValue(undefined),
  } satisfies AiUsageRepository;
}

describe('AiUsageService', () => {
  it('libera quando há saldo e devolve o status', async () => {
    const service = new AiUsageService(
      repository({ tokensThisMonth: 1_000, questionsToday: 1, assistToday: 0 }),
    );
    const status = await service.assertAllowed(free);
    expect(status.allowed).toBe(true);
    expect(status.tokens.percent).toBe(1);
  });

  it('bloqueia com 429 ao esgotar os tokens do mês, sem chamar a IA', async () => {
    const service = new AiUsageService(
      repository({
        tokensThisMonth: 100_000,
        questionsToday: 0,
        assistToday: 0,
      }),
    );
    const error = await service.assertAllowed(free).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiQuotaExceededException);
    const exception = error as AiQuotaExceededException;
    expect(exception.getStatus()).toBe(429);
    expect(exception.getResponse()).toMatchObject({
      code: 'AI_QUOTA_EXCEEDED',
      reason: 'MONTHLY_TOKENS',
    });
  });

  it('bloqueia o Gratuito na 11ª pergunta do dia, mas não o Pro', async () => {
    const counters = { tokensThisMonth: 0, questionsToday: 10, assistToday: 0 };
    await expect(
      new AiUsageService(repository(counters)).assertAllowed(free),
    ).rejects.toMatchObject({
      response: { reason: 'DAILY_QUESTIONS' },
    });
    await expect(
      new AiUsageService(repository(counters)).assertAllowed({
        ...free,
        plan: 'pro',
      }),
    ).resolves.toMatchObject({ allowed: true });
  });

  it('registra o uso e devolve a cota atualizada', async () => {
    const repo = repository({
      tokensThisMonth: 79_000,
      questionsToday: 4,
      assistToday: 0,
    });
    const service = new AiUsageService(repo);
    const reservation = await service.reserve(free);

    const after = await service.record(free, reservation, {
      model: 'apex-qwen',
      operation: 'tutor.chat',
      promptTokens: 700,
      completionTokens: 400,
      latencyMs: 900,
    });

    expect(repo.finalize).toHaveBeenCalledWith(
      free.id,
      42,
      expect.objectContaining({
        operation: 'tutor.chat',
        promptTokens: 700,
      }),
    );
    expect(after.tokens.used).toBe(80_100);
    expect(after.tokens.percent).toBe(80);
    expect(after.warning).toBe(true);
    expect(after.questions.usedToday).toBe(5);
  });

  it('debita da cota os tokens × multiplicador do modelo que respondeu', async () => {
    const repo = repository({
      tokensThisMonth: 0,
      questionsToday: 0,
      assistToday: 0,
    });
    const service = new AiUsageService(repo);
    const after = await service.record(free, await service.reserve(free), {
      model: 'openai/gpt-oss-120b',
      operation: 'tutor.chat',
      promptTokens: 700,
      completionTokens: 400,
      latencyMs: 900,
    });

    expect(repo.finalize).toHaveBeenCalledWith(
      free.id,
      42,
      expect.objectContaining({
        provider: 'groq',
        billedTokens: 1_650,
        promptTokens: 700,
        estimatedCostUsd: 0.000345,
      }),
    );
    expect(after.tokens.used).toBe(1_650);
  });

  it('não perde a resposta se o registro falhar', async () => {
    const repo = repository({
      tokensThisMonth: 0,
      questionsToday: 0,
      assistToday: 0,
    });
    repo.finalize.mockRejectedValue(new Error('db down'));
    const service = new AiUsageService(repo);
    const reservation = await service.reserve(free);
    await expect(
      service.record(free, reservation, {
        model: 'm',
        operation: 'learning.assist',
        promptTokens: 10,
        completionTokens: 10,
        latencyMs: 1,
      }),
    ).resolves.toMatchObject({ tokens: { used: 20 } });
  });

  it('reserva sob o repositório e bloqueia atomicamente quando perdeu a corrida', async () => {
    const repo = repository({
      tokensThisMonth: 0,
      questionsToday: 10,
      assistToday: 0,
    });
    const service = new AiUsageService(repo);

    await expect(service.reserve(free)).rejects.toBeInstanceOf(
      AiQuotaExceededException,
    );
    expect(repo.reserve).toHaveBeenCalledOnce();
  });

  it('libera a reserva se a chamada ao provedor falhar', async () => {
    const repo = repository({
      tokensThisMonth: 0,
      questionsToday: 0,
      assistToday: 0,
    });
    const service = new AiUsageService(repo);
    const reservation = await service.reserve(free);

    await service.release(free, reservation, 'PROVIDER_ERROR');

    expect(repo.release).toHaveBeenCalledWith(free.id, 42, 'PROVIDER_ERROR');
  });

  it('sem banco a cota fica desligada (zero consumo)', async () => {
    const status = await new AiUsageService(null).status(free);
    expect(status.allowed).toBe(true);
    expect(status.tokens.used).toBe(0);
  });

  it('bloqueia o apoio da página Aprender no 6º uso do dia do Gratuito', async () => {
    const service = new AiUsageService(
      repository({ tokensThisMonth: 0, questionsToday: 0, assistToday: 5 }),
    );
    await expect(
      service.assertAllowed(free, 'learning.assist'),
    ).rejects.toMatchObject({ response: { reason: 'DAILY_ASSIST' } });
    await expect(
      service.assertAllowed(free, 'tutor.chat'),
    ).resolves.toBeDefined();
  });
});
