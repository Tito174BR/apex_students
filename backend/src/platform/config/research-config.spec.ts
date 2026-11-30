import { describe, expect, it } from 'vitest';
import { loadResearchConfig } from './research-config.js';

describe('loadResearchConfig', () => {
  it('padrão: pesquisa pela IA com a chave do Groq', () => {
    expect(
      loadResearchConfig({ GROQ_API_KEY: 'g', FIRECRAWL_API_KEY: 'f' }),
    ).toMatchObject({
      provider: 'ai',
      apiKey: 'g',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'openai/gpt-oss-20b',
      monthlySearches: 1000,
    });
  });

  it('Firecrawl só quando escolhido; sem a chave do escolhido, desligada', () => {
    expect(
      loadResearchConfig({
        RESEARCH_PROVIDER: 'firecrawl',
        FIRECRAWL_API_KEY: 'f',
      }),
    ).toMatchObject({
      provider: 'firecrawl',
      apiKey: 'f',
      monthlySearches: 120,
    });
    expect(loadResearchConfig({ FIRECRAWL_API_KEY: 'f' })).toBeNull();
    expect(
      loadResearchConfig({ RESEARCH_PROVIDER: 'firecrawl', GROQ_API_KEY: 'g' }),
    ).toBeNull();
  });

  it('teto global configurável', () => {
    expect(
      loadResearchConfig({
        GROQ_API_KEY: 'g',
        RESEARCH_MONTHLY_SEARCHES: '300',
      })?.monthlySearches,
    ).toBe(300);
  });
});
