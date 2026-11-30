import { describe, expect, it, vi } from 'vitest';
import { FirecrawlClient } from './firecrawl.client.js';

const config = {
  baseUrl: 'https://api.firecrawl.dev',
  apiKey: 'fc-example',
  timeoutMs: 1_000,
  maxCharacters: 100_000,
};

describe('FirecrawlClient', () => {
  it('extrai markdown e metadados pela API v2', async () => {
    const request = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              markdown:
                '# Edital\n\nConteúdo programático oficial para estudo.',
              metadata: {
                title: 'Edital 2026',
                statusCode: 200,
                contentType: 'application/pdf',
              },
            },
          }),
          { status: 200 },
        ),
    );
    const client = new FirecrawlClient(config, request as typeof fetch);
    await expect(
      client.extract('https://example.com/edital.pdf'),
    ).resolves.toMatchObject({
      title: 'Edital 2026',
      contentType: 'application/pdf',
    });
    expect(request).toHaveBeenCalledWith(
      'https://api.firecrawl.dev/v2/scrape',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('rejeita página que não carregou corretamente', async () => {
    const request = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              markdown: 'conteúdo suficiente para passar no tamanho',
              metadata: { statusCode: 403 },
            },
          }),
          { status: 200 },
        ),
    );
    await expect(
      new FirecrawlClient(config, request as typeof fetch).extract(
        'https://example.com',
      ),
    ).rejects.toThrow('status 403');
  });
});
