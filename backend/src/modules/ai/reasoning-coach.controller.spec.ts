import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { AiUsageService } from './ai-usage.service.js';
import { ReasoningCoachController } from './reasoning-coach.controller.js';
import type { ReasoningCoachService } from './reasoning-coach.service.js';

const account = { id: 'u-1', role: 'STUDENT', plan: 'free' } as AuthAccount;
const body = {
  question: 'Quanto é 1/2 + 1/3?',
  studentReasoning: 'Somei os de cima e os de baixo.',
};

function setup(analyze: ReturnType<typeof vi.fn>) {
  const reservation = { id: 7, before: {} };
  const usage = {
    reserve: vi.fn().mockResolvedValue(reservation),
    release: vi.fn().mockResolvedValue(undefined),
    record: vi.fn().mockResolvedValue({ allowed: true }),
  };
  const controller = new ReasoningCoachController(
    { analyze, socratic: analyze } as unknown as ReasoningCoachService,
    usage as unknown as AiUsageService,
  );
  return { controller, usage, reservation };
}

describe('ReasoningCoachController', () => {
  it('cobra a análise na cota de apoio ao estudo', async () => {
    const analyze = vi.fn().mockResolvedValue({
      hypothesis: 'Soma numeradores e denominadores.',
      followUpQuestion: 'O que o denominador representa?',
      confidence: 0.6,
      model: 'm',
      usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
    });
    const { controller, usage, reservation } = setup(analyze);

    const result = await controller.analyze(account, body);

    expect(usage.reserve).toHaveBeenCalledWith(account, 'learning.assist');
    expect(usage.record).toHaveBeenCalledWith(
      account,
      reservation,
      expect.objectContaining({
        operation: 'learning.assist',
        promptTokens: 10,
        completionTokens: 5,
      }),
    );
    expect(result.quota).toEqual({ allowed: true });
  });

  it('falha da IA devolve a reserva e responde 502', async () => {
    const { controller, usage, reservation } = setup(
      vi.fn().mockRejectedValue(new Error('timeout')),
    );
    await expect(controller.socratic(account, body)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
    expect(usage.release).toHaveBeenCalledWith(account, reservation);
    expect(usage.record).not.toHaveBeenCalled();
  });

  it('entrada inválida não reserva cota', () => {
    const { controller, usage } = setup(vi.fn());
    expect(() =>
      controller.analyze(account, { question: '', studentReasoning: 'x' }),
    ).toThrow(BadRequestException);
    expect(usage.reserve).not.toHaveBeenCalled();
  });
});
