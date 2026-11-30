import { describe, expect, it } from 'vitest';
import { loadFirecrawlConfig } from './firecrawl-config.js';

describe('loadFirecrawlConfig', () => {
  it('fica desligado por padrão', () => {
    expect(loadFirecrawlConfig({})).toBeNull();
  });

  it('exige chave quando habilitado', () => {
    expect(() => loadFirecrawlConfig({ FIRECRAWL_ENABLED: 'true' })).toThrow(
      'FIRECRAWL_API_KEY',
    );
  });

  it('carrega configuração segura', () => {
    expect(
      loadFirecrawlConfig({
        FIRECRAWL_ENABLED: 'true',
        FIRECRAWL_API_KEY: 'fc-example',
      }),
    ).toMatchObject({
      baseUrl: 'https://api.firecrawl.dev',
      timeoutMs: 60_000,
      maxCharacters: 2_000_000,
    });
  });
});
