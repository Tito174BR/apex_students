import type { WebResult } from '../../core/content/personal-topic.js';
import type { WebResearcher } from '../../core/ports/web-researcher.js';
import type { ResearchConfig } from '../../platform/config/research-config.js';

type Fetcher = typeof fetch;

interface SearchResponse {
  success?: unknown;
  data?: { web?: unknown };
}

/** Busca e leitura num só passo pela API do Firecrawl (`POST /v2/search` com markdown de cada página). */
export class FirecrawlResearcher implements WebResearcher {
  constructor(
    private readonly config: ResearchConfig,
    private readonly fetcher: Fetcher = fetch,
  ) {}

  async search(query: string): Promise<WebResult[]> {
    const response = await this.fetcher(`${this.config.baseUrl}/v2/search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        query: query.slice(0, 500),
        limit: 5,
        country: 'BR',
        timeout: this.config.timeoutMs,
        // `parsers: []`: o Firecrawl cobra 1 crédito por página de PDF lido; uma apostila de 70
        // páginas custaria dez vezes uma busca comum. Sem o parser, PDF vem sem texto e é descartado.
        scrapeOptions: { formats: [{ type: 'markdown' }], parsers: [] },
      }),
      signal: AbortSignal.timeout(this.config.timeoutMs + 5_000),
    });
    if (!response.ok) {
      throw new Error(`Firecrawl respondeu ${response.status}`);
    }
    const body = (await response.json()) as SearchResponse;
    const web = body.data?.web;
    if (!Array.isArray(web)) return [];
    return web.flatMap((item): WebResult[] => {
      const { url, title, markdown, description } = item as Record<
        string,
        unknown
      >;
      const text =
        typeof markdown === 'string'
          ? markdown
          : typeof description === 'string'
            ? description
            : '';
      return typeof url === 'string' && text
        ? [{ url, title: typeof title === 'string' ? title : '', text }]
        : [];
    });
  }
}
