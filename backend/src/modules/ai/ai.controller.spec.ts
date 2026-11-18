import { BadRequestException } from '@nestjs/common';
import type { AiProvider } from '../../core/ports/ai-provider.js';
import { AiController } from './ai.controller.js';
import { ReasoningCoachService } from './reasoning-coach.service.js';
import { TutorService } from './tutor.service.js';

describe('AiController reasoning routes', () => {
  function controllerWith(provider: AiProvider) {
    return new AiController(
      provider,
      new TutorService(provider),
      new ReasoningCoachService(provider),
      {
        available: true,
        findByToken: vi.fn().mockResolvedValue({ user: { id: 'student-1' } }),
      } as never,
      {
        available: true,
        reserveTutorQuota: vi.fn().mockResolvedValue('reservation-1'),
        settleTutorUsage: vi.fn(),
        releaseTutorReservation: vi.fn(),
      } as never,
      { enqueue: vi.fn().mockResolvedValue({ id: 'job-1' }) } as never,
    );
  }

  it('returns a validated reasoning hypothesis', async () => {
    const provider = {
      chat: vi.fn().mockResolvedValue({
        model: 'test',
        content: JSON.stringify({
          hypothesis: 'Soma numeradores e denominadores diretamente.',
          followUpQuestion: 'O que precisa ser igual antes de somar frações?',
          confidence: 0.8,
        }),
        finishReason: 'stop',
        usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
      }),
    } as unknown as AiProvider;
    const controller = controllerWith(provider);

    await expect(
      controller.analyzeReasoning(
        {
          question: 'Quanto é 1/2 + 1/3?',
          studentReasoning: 'Somei em cima e embaixo.',
        },
        { headers: { cookie: 'apex_session=token' } } as never,
      ),
    ).resolves.toMatchObject({ confidence: 0.8 });
  });

  it('rejects malformed context before calling the provider', async () => {
    const chat = vi.fn();
    const provider = { chat } as unknown as AiProvider;
    const controller = controllerWith(provider);
    await expect(
      controller.socraticReasoning({ question: '', studentReasoning: '' }, {
        headers: {},
      } as never),
    ).rejects.toThrow(BadRequestException);
    expect(chat).not.toHaveBeenCalled();
  });
});
