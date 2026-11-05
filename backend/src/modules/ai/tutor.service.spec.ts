import type { AiProvider } from '../../core/ports/ai-provider.js';
import { TutorService } from './tutor.service.js';

describe('TutorService', () => {
  it('wraps student input with product governance', async () => {
    const chat = vi.fn().mockResolvedValue({
      model: 'apex-qwen',
      content: 'Uma resposta',
      finishReason: 'stop',
      usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
    });
    const provider: AiProvider = {
      health: vi.fn(),
      listModels: vi.fn(),
      chat,
    };
    const service = new TutorService(provider);

    await service.reply({ message: 'Explique fotossíntese.' });

    expect(chat).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [
          expect.objectContaining({
            role: 'system',
            content: expect.stringContaining('tutor'),
          }),
          { role: 'user', content: 'Explique fotossíntese.' },
        ],
      }),
    );
  });

  it('enforces the output budget', async () => {
    const chat = vi.fn();
    const provider = { chat } as unknown as AiProvider;
    const service = new TutorService(provider);
    await expect(
      service.reply({ message: 'Teste', maxOutputTokens: 1001 }),
    ).rejects.toThrow('maxOutputTokens');
    expect(chat).not.toHaveBeenCalled();
  });
});
