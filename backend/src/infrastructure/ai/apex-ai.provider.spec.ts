import { ApexAiProvider } from './apex-ai.provider.js';

const config = {
  provider: 'apex',
  baseUrl: 'https://example.test/v1',
  apiKey: 'test-key',
  model: 'apex-qwen',
  timeoutMs: 1000,
};

describe('ApexAiProvider', () => {
  it('maps an OpenAI-compatible response into the domain contract', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          model: 'apex-qwen',
          choices: [
            {
              finish_reason: 'stop',
              message: { content: 'Resposta educacional' },
            },
          ],
          usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
        }),
        { status: 200 },
      ),
    );
    const provider = new ApexAiProvider(config, fetcher);

    const result = await provider.chat({
      messages: [{ role: 'user', content: 'Explique.' }],
      temperature: 0.2,
      maxOutputTokens: 100,
    });

    expect(result.content).toBe('Resposta educacional');
    expect(result.usage.totalTokens).toBe(14);
    expect(fetcher).toHaveBeenCalledWith(
      'https://example.test/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.any(Headers),
      }),
    );
    const headers = fetcher.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer test-key');
  });

  it('does not expose a configured key in provider errors', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('', { status: 401 }));
    const provider = new ApexAiProvider(config, fetcher);

    await expect(
      provider.chat({
        messages: [{ role: 'user', content: 'Teste' }],
        temperature: 0.2,
        maxOutputTokens: 10,
      }),
    ).rejects.not.toThrow('test-key');
  });
});
