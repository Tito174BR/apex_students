import {
  AiProviderHttpError,
  OpenAiCompatibleClient,
} from './openai-compatible.client.js';
import type { AiProviderConfig } from '../../platform/config/ai-config.js';

const config: AiProviderConfig = {
  name: 'deepseek',
  baseUrl: 'https://example.test/v1',
  apiKey: 'test-key',
  extraBody: { thinking: { type: 'disabled' } },
};
const client = (fetcher: typeof fetch) =>
  new OpenAiCompatibleClient(config, 1000, fetcher);

describe('OpenAiCompatibleClient', () => {
  it('maps an OpenAI-compatible response into the domain contract', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(
          [
            'data: {"model":"apex-qwen","choices":[{"delta":{"content":"Resposta "},"finish_reason":null}]}',
            '',
            'data: {"choices":[{"delta":{"content":"educacional"},"finish_reason":"stop"}]}',
            '',
            'data: {"choices":[],"usage":{"prompt_tokens":10,"completion_tokens":4,"total_tokens":14}}',
            '',
            'data: [DONE]',
            '',
          ].join('\n'),
          { status: 200 },
        ),
      );
    const provider = client(fetcher);

    const result = await provider.chat('m', {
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
    expect(headers.get('Accept')).toBe('text/event-stream');
    const requestBody = fetcher.mock.calls[0]?.[1]?.body;
    expect(typeof requestBody).toBe('string');
    expect(JSON.parse(requestBody as string)).toMatchObject({
      stream: true,
      stream_options: { include_usage: true },
    });
  });

  it('manda imagem no formato de partes só na mensagem que tem imagem (BR-AI-015)', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(
          'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
          { status: 200 },
        ),
      );
    await client(fetcher).chat('m', {
      messages: [
        { role: 'system', content: 'Leia.' },
        {
          role: 'user',
          content: 'Foto:',
          images: ['data:image/png;base64,AA'],
        },
      ],
      temperature: 0,
      maxOutputTokens: 10,
    });
    const body = JSON.parse(String(fetcher.mock.calls[0]![1]!.body)) as {
      messages: unknown[];
    };
    expect(body.messages).toEqual([
      { role: 'system', content: 'Leia.' },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Foto:' },
          { type: 'image_url', image_url: { url: 'data:image/png;base64,AA' } },
        ],
      },
    ]);
  });

  it('parses events split across network chunks', async () => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'data: {"model":"apex-qwen","choices":[{"delta":{"content":"O',
          ),
        );
        controller.enqueue(
          encoder.encode('K"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'),
        );
        controller.close();
      },
    });
    const provider = client(
      vi.fn<typeof fetch>().mockResolvedValue(new Response(body)),
    );

    await expect(
      provider.chat('m', {
        messages: [{ role: 'user', content: 'Teste' }],
        temperature: 0,
        maxOutputTokens: 10,
      }),
    ).resolves.toMatchObject({ content: 'OK', finishReason: 'stop' });
  });

  it('does not expose a configured key in provider errors', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('', { status: 401 }));
    const provider = client(fetcher);

    await expect(
      provider.chat('m', {
        messages: [{ role: 'user', content: 'Teste' }],
        temperature: 0.2,
        maxOutputTokens: 10,
      }),
    ).rejects.not.toThrow('test-key');
  });

  it('sends the provider fixed body fields and maps unreachable to retryable', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new TypeError('fetch failed'));
    const error = await client(fetcher)
      .chat('m', {
        messages: [{ role: 'user', content: 'Teste' }],
        temperature: 0,
        maxOutputTokens: 10,
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiProviderHttpError);
    expect((error as AiProviderHttpError).retryable).toBe(true);
    expect(
      JSON.parse(fetcher.mock.calls[0]?.[1]?.body as string),
    ).toMatchObject({
      model: 'm',
      thinking: { type: 'disabled' },
    });
  });

  it('treats a 400 for an unknown model as 404 (retryable), other 400s are not', async () => {
    const reply = (body: string) =>
      client(
        vi
          .fn<typeof fetch>()
          .mockResolvedValue(new Response(body, { status: 400 })),
      )
        .chat('x', {
          messages: [{ role: 'user', content: 'x' }],
          temperature: 0,
          maxOutputTokens: 1,
        })
        .then(
          () => {
            throw new Error('esperava erro');
          },
          (e: unknown) => e as AiProviderHttpError,
        );
    const unknown = await reply(
      '{"error":{"message":"The supported API model names are deepseek-flash, deepseek-v4-pro, but you passed x."}}',
    );
    expect([unknown.status, unknown.retryable]).toEqual([404, true]);
    const invalid = await reply(
      '{"error":{"message":"max_tokens is invalid"}}',
    );
    expect([invalid.status, invalid.retryable]).toEqual([400, false]);
  });

  it('pouco raciocínio só vai para a família gpt-oss', async () => {
    const stream = () =>
      new Response(
        'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
        { status: 200 },
      );
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => stream());
    const provider = client(fetcher);
    const input = {
      messages: [{ role: 'user' as const, content: 'x' }],
      temperature: 0,
      maxOutputTokens: 10,
      reasoning: 'low' as const,
    };
    await provider.chat('openai/gpt-oss-20b', input);
    await provider.chat('qwen/qwen3.8-27b', input);
    const bodies = fetcher.mock.calls.map(
      ([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>,
    );
    expect(bodies[0]!.reasoning_effort).toBe('low');
    expect(bodies[1]).not.toHaveProperty('reasoning_effort');
  });

  it('reads Groq usage from x_groq when usage is absent', async () => {
    const result = await client(
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          new Response(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}],"x_groq":{"usage":{"prompt_tokens":7,"completion_tokens":2}}}\n\n',
          ),
        ),
    ).chat('m', {
      messages: [{ role: 'user', content: 'x' }],
      temperature: 0,
      maxOutputTokens: 5,
    });
    expect(result.usage).toEqual({
      promptTokens: 7,
      completionTokens: 2,
      totalTokens: 9,
    });
  });

  it('estimates usage when the stream does not report it', async () => {
    const provider = client(
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          new Response(
            'data: {"choices":[{"delta":{"content":"abcdef"},"finish_reason":"stop"}]}\n\n',
          ),
        ),
    );

    const result = await provider.chat('m', {
      messages: [{ role: 'user', content: 'abcdefghi' }],
      temperature: 0,
      maxOutputTokens: 10,
    });

    expect(result.usage).toEqual({
      promptTokens: 3,
      completionTokens: 2,
      totalTokens: 5,
    });
  });
});
