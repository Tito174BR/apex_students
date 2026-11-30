import { describe, expect, it, vi } from 'vitest';
import { AiWebResearcher } from './ai-web-researcher.js';

const config = {
  provider: 'ai' as const,
  apiKey: 'k',
  baseUrl: 'https://groq.test/v1',
  timeoutMs: 10_000,
  model: 'openai/gpt-oss-20b',
  monthlySearches: 10,
};
const ok = (content: string, urls: string[]) =>
  new Response(
    JSON.stringify({
      choices: [
        {
          message: {
            content,
            executed_tools: [
              {
                type: 'browser_search',
                search_results: {
                  results: urls.map((url, i) => ({ url, title: `Fonte ${i}` })),
                },
              },
            ],
          },
        },
      ],
    }),
    { status: 200 },
  );

describe('AiWebResearcher', () => {
  it('pede a busca embutida e devolve o texto com a primeira fonte https', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        ok('Material sobre ReplicaSet.', [
          'http://x.test',
          'https://k8s.io/rs',
        ]),
      );
    const results = await new AiWebResearcher(config, fetcher).search(
      'ReplicaSet',
    );
    expect(results).toEqual([
      {
        url: 'https://k8s.io/rs',
        title: 'Fonte 1',
        text: 'Material sobre ReplicaSet.',
      },
    ]);
    const body = JSON.parse(String(fetcher.mock.calls[0]![1]!.body)) as Record<
      string,
      unknown
    >;
    expect(body).toMatchObject({
      model: 'openai/gpt-oss-20b',
      tools: [{ type: 'browser_search' }],
      reasoning_effort: 'low',
    });
  });

  it('no limite por minuto espera e tenta mais uma vez', async () => {
    const wait = vi.fn(async () => undefined);
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response('', { status: 429, headers: { 'retry-after': '7' } }),
      )
      .mockResolvedValueOnce(ok('Texto.', ['https://a.test']));
    const results = await new AiWebResearcher(config, fetcher, wait).search(
      'x',
    );
    expect(wait).toHaveBeenCalledWith(7000);
    expect(results).toHaveLength(1);
  });

  it('sem fonte https não devolve material; erro do provedor vira falha', async () => {
    const empty = vi
      .fn<typeof fetch>()
      .mockResolvedValue(ok('Texto.', ['http://a.test']));
    await expect(
      new AiWebResearcher(config, empty).search('x'),
    ).resolves.toEqual([]);
    const down = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('', { status: 500 }));
    await expect(new AiWebResearcher(config, down).search('x')).rejects.toThrow(
      '500',
    );
  });
});
