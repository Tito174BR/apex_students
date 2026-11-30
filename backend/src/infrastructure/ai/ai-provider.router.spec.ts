import { InferenceGate } from '../../core/ai/inference-gate.js';
import type { AiChatRequest } from '../../core/ports/ai-provider.js';
import { loadAiConfig } from '../../platform/config/ai-config.js';
import { AiProviderRouter, MAX_ATTEMPTS } from './ai-provider.router.js';
import { OpenAiCompatibleClient } from './openai-compatible.client.js';

const ok = (content: string) =>
  new Response(
    `data: {"choices":[{"delta":{"content":"${content}"},"finish_reason":"stop"}],"usage":{"prompt_tokens":5,"completion_tokens":1}}\n\ndata: [DONE]\n\n`,
  );
const request = (models?: string[]): AiChatRequest => ({
  messages: [{ role: 'user', content: 'oi' }],
  temperature: 0,
  maxOutputTokens: 5,
  ...(models ? { models } : {}),
});
const config = (env: Record<string, string> = {}) =>
  loadAiConfig({ GROQ_API_KEY: 'g', DEEPSEEK_API_KEY: 'd', ...env });

/** Roteia por host para simular cada provedor sem rede nem tokens. */
function fakeProviders(groq: () => Response, deepseek: () => Response) {
  return vi.fn<typeof fetch>((url) =>
    Promise.resolve(String(url).includes('groq') ? groq() : deepseek()),
  );
}
function router(
  fetcher: typeof fetch,
  env?: Record<string, string>,
  now = () => 0,
) {
  const c = config(env);
  const clients = new Map(
    c.providers.map((p) => [
      p.name,
      new OpenAiCompatibleClient(p, 1_000, fetcher),
    ]),
  );
  return new AiProviderRouter(c, clients, new InferenceGate(2, 2, 1_000), now);
}
const sentTo = (fetcher: ReturnType<typeof fakeProviders>) =>
  fetcher.mock.calls.map(([url, init]) => [
    String(url).includes('groq') ? 'groq' : 'deepseek',
    JSON.parse(init?.body as string).model as string,
  ]);

describe('AiProviderRouter', () => {
  it('sends each model to its own provider', async () => {
    const fetcher = fakeProviders(
      () => ok('g'),
      () => ok('d'),
    );
    const result = await router(fetcher).chat(request(['deepseek-flash']));
    expect(result).toMatchObject({ model: 'deepseek-flash', content: 'd' });
    expect(sentTo(fetcher)).toEqual([['deepseek', 'deepseek-flash']]);
  });

  it('falls back across providers when the first one is down, billing the model that answered', async () => {
    const fetcher = fakeProviders(
      () => new Response('', { status: 503 }),
      () => ok('d'),
    );
    const result = await router(fetcher).chat(
      request(['openai/gpt-oss-20b', 'deepseek-flash']),
    );
    expect(result.model).toBe('deepseek-flash');
    expect(sentTo(fetcher)).toEqual([
      ['groq', 'openai/gpt-oss-20b'],
      ['deepseek', 'deepseek-flash'],
    ]);
  });

  it('puts a failed provider in cooldown for the next requests', async () => {
    let groqDown = true;
    const fetcher = fakeProviders(
      () =>
        groqDown
          ? new Response('', { status: 429, headers: { 'retry-after': '30' } })
          : ok('g'),
      () => ok('d'),
    );
    let clock = 0;
    const r = router(fetcher, {}, () => clock);
    await r.chat(request(['openai/gpt-oss-20b', 'deepseek-flash']));
    expect([...r.coolingDown()]).toEqual(['groq']);

    groqDown = false;
    fetcher.mockClear();
    await r.chat(request(['openai/gpt-oss-20b', 'deepseek-flash']));
    expect(sentTo(fetcher)[0]).toEqual(['deepseek', 'deepseek-flash']);

    clock = 31_000; // Retry-After venceu
    fetcher.mockClear();
    await r.chat(request(['openai/gpt-oss-20b', 'deepseek-flash']));
    expect(sentTo(fetcher)[0]).toEqual(['groq', 'openai/gpt-oss-20b']);
  });

  // REG-AI-006: a aula (8 mil tokens de saída) passava do limite por minuto do Groq, que recusa
  // com 413 antes de processar; o erro ia direto para o aluno nas primeiras tentativas.
  it('pedido grande demais para um modelo (413) tenta o próximo, sem esfriar o provedor', async () => {
    const fetcher = fakeProviders(
      () => new Response('', { status: 413 }),
      () => ok('d'),
    );
    const r = router(fetcher);
    const result = await r.chat(
      request(['openai/gpt-oss-20b', 'deepseek-flash']),
    );
    expect(result.model).toBe('deepseek-flash');
    expect(sentTo(fetcher)).toEqual([
      ['groq', 'openai/gpt-oss-20b'],
      ['deepseek', 'deepseek-flash'],
    ]);
    // Pedidos menores continuam cabendo no Groq.
    expect([...r.coolingDown()]).toEqual([]);
  });

  it('does not retry an invalid request (400) on another provider', async () => {
    const fetcher = fakeProviders(
      () => new Response('', { status: 400 }),
      () => ok('d'),
    );
    await expect(
      router(fetcher).chat(request(['openai/gpt-oss-20b', 'deepseek-flash'])),
    ).rejects.toThrow('(400)');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('never switches provider after the stream started', async () => {
    const broken = () =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(
              new TextEncoder().encode(
                'data: {"choices":[{"delta":{"content":"meia"}}]}\n',
              ),
            );
            c.error(new Error('conexão caiu'));
          },
        }),
      );
    const fetcher = fakeProviders(broken, () => ok('d'));
    await expect(
      router(fetcher).chat(request(['openai/gpt-oss-20b', 'deepseek-flash'])),
    ).rejects.toThrow('conexão caiu');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('caps attempts instead of retrying forever', async () => {
    const fetcher = fakeProviders(
      () => new Response('', { status: 500 }),
      () => new Response('', { status: 500 }),
    );
    await expect(
      router(fetcher).chat(
        request([
          'openai/gpt-oss-20b',
          'deepseek-flash',
          'openai/gpt-oss-120b',
          'qwen/qwen3.8-27b',
          'deepseek-v4-pro',
        ]),
      ),
    ).rejects.toThrow('(500)');
    expect(fetcher).toHaveBeenCalledTimes(MAX_ATTEMPTS);
  });

  it('skips models whose provider has no key', async () => {
    const fetcher = fakeProviders(
      () => ok('g'),
      () => ok('d'),
    );
    const r = AiProviderRouter.fromConfig(
      loadAiConfig({ GROQ_API_KEY: 'g' }),
      fetcher,
    );
    const result = await r.chat(
      request(['deepseek-flash', 'openai/gpt-oss-20b']),
    );
    expect(result.model).toBe('openai/gpt-oss-20b');
    expect(sentTo(fetcher)).toEqual([['groq', 'openai/gpt-oss-20b']]);
  });

  it('internal flows without a model list use AI_MODEL first', async () => {
    const fetcher = fakeProviders(
      () => ok('g'),
      () => ok('d'),
    );
    await router(fetcher, { AI_MODEL: 'deepseek-flash' }).chat(request());
    expect(sentTo(fetcher)).toEqual([['deepseek', 'deepseek-flash']]);
  });

  it('lists models from every provider that answers', async () => {
    const fetcher = fakeProviders(
      () => new Response('', { status: 503 }),
      () => Response.json({ data: [{ id: 'deepseek-flash' }] }),
    );
    expect(await router(fetcher).listModels()).toEqual([
      { id: 'deepseek-flash' },
    ]);
  });
});
