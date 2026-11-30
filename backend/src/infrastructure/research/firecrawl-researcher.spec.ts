import { describe, expect, it, vi } from 'vitest';
import { loadResearchConfig } from '../../platform/config/research-config.js';
import { FirecrawlResearcher } from './firecrawl-researcher.js';

const config = {
  provider: 'firecrawl' as const,
  model: '',
  apiKey: 'chave',
  baseUrl: 'https://api.test',
  timeoutMs: 10_000,
  monthlySearches: 120,
};
const reply = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe('FirecrawlResearcher', () => {
  it('pede busca com markdown e devolve só os resultados com url e texto', async () => {
    const fetcher = reply({
      success: true,
      data: {
        web: [
          { url: 'https://a.com', title: 'A', markdown: 'texto A' },
          { url: 'https://b.com', title: 'B', description: 'só descrição' },
          { url: 'https://c.com', title: 'C' },
          { title: 'sem url', markdown: 'x' },
        ],
      },
    });
    const results = await new FirecrawlResearcher(
      config,
      fetcher as never,
    ).search('Funções');
    expect(results).toEqual([
      { url: 'https://a.com', title: 'A', text: 'texto A' },
      { url: 'https://b.com', title: 'B', text: 'só descrição' },
    ]);
    const [url, init] = fetcher.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://api.test/v2/search');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer chave',
    );
    expect(JSON.parse(init.body as string)).toMatchObject({
      query: 'Funções',
      scrapeOptions: { formats: [{ type: 'markdown' }], parsers: [] },
    });
  });

  it('falha com o status quando o serviço recusa e devolve vazio sem resultados', async () => {
    await expect(
      new FirecrawlResearcher(config, reply({}, 402) as never).search('x'),
    ).rejects.toThrow('402');
    await expect(
      new FirecrawlResearcher(config, reply({ data: {} }) as never).search('x'),
    ).resolves.toEqual([]);
  });
});

describe('loadResearchConfig', () => {
  it('fica desligada sem chave e limita o timeout', () => {
    expect(loadResearchConfig({})).toBeNull();
    expect(
      loadResearchConfig({
        RESEARCH_PROVIDER: 'firecrawl',
        FIRECRAWL_API_KEY: ' k ',
      }),
    ).toMatchObject({
      apiKey: 'k',
      baseUrl: 'https://api.firecrawl.dev',
      timeoutMs: 30_000,
    });
    expect(
      loadResearchConfig({
        RESEARCH_PROVIDER: 'firecrawl',
        FIRECRAWL_API_KEY: 'k',
        FIRECRAWL_TIMEOUT_MS: '99999',
      })!.timeoutMs,
    ).toBe(30_000);
  });

  it('teto global mensal de pesquisas: 120 por padrão, aceita só inteiro positivo', () => {
    const budget = (value?: string) =>
      loadResearchConfig({
        RESEARCH_PROVIDER: 'firecrawl',
        FIRECRAWL_API_KEY: 'k',
        ...(value === undefined ? {} : { FIRECRAWL_MONTHLY_SEARCHES: value }),
      })!.monthlySearches;
    expect(budget()).toBe(120);
    expect(budget('600')).toBe(600);
    for (const bad of ['0', '-5', '1.5', 'abc', ''])
      expect(budget(bad)).toBe(120);
  });
});
