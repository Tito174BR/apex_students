import type { AiProvider } from '../../core/ports/ai-provider.js';
import { ReasoningCoachService } from './reasoning-coach.service.js';

const context = {
  question: 'Quanto é 1/2 + 1/3?',
  studentReasoning: 'Somei os números de cima e os de baixo.',
  givenAnswer: '2/5',
  correctAnswer: '5/6',
};

function serviceWith(contents: string[]) {
  let call = 0;
  const chat = vi.fn(async () => ({
    model: 'test',
    content: contents[call++]!,
    finishReason: 'stop',
    usage: { promptTokens: 2, completionTokens: 3, totalTokens: 5 },
  }));
  return {
    service: new ReasoningCoachService({ chat } as unknown as AiProvider),
    chat,
  };
}

describe('ReasoningCoachService', () => {
  it('validates the hypothesis and treats student text as data', async () => {
    const { service, chat } = serviceWith([
      JSON.stringify({
        hypothesis: 'Soma numeradores e denominadores diretamente.',
        followUpQuestion: 'O que precisa ser igual antes de somar frações?',
        confidence: 0.8,
      }),
    ]);
    await expect(service.analyze(context)).resolves.toMatchObject({
      confidence: 0.8,
    });
    expect(chat.mock.calls[0]![0].messages[1].content).toContain(
      '<contexto_do_estudo>',
    );
  });

  it('retries once and requires exactly three progressive hints', async () => {
    const { service, chat } = serviceWith([
      '{}',
      JSON.stringify({
        openingQuestion: 'O que representa o denominador?',
        hints: [
          'Lembre das partes.',
          'Encontre um denominador comum.',
          'Compare pedaços de tamanhos diferentes.',
        ],
        directAnswer: 'Use sextos: 3/6 + 2/6 = 5/6.',
      }),
    ]);
    const result = await service.socratic(context);
    expect(result.hints).toHaveLength(3);
    expect(result.usage.totalTokens).toBe(10);
    expect(chat).toHaveBeenCalledTimes(2);
  });
});
