import { loadAiConfig } from './ai-config.js';

describe('loadAiConfig', () => {
  it('enables every provider that has a key in multi mode', () => {
    const config = loadAiConfig({
      AI_PROVIDER: 'multi',
      AI_ROUTING_STRATEGY: 'round-robin',
      GROQ_API_KEY: 'g',
      DEEPSEEK_API_KEY: 'd',
      DEEPSEEK_BASE_URL: 'https://api.deepseek.com/v1/',
      AI_TIMEOUT_MS: '12000',
    });
    expect(config.strategy).toBe('round-robin');
    expect(config.timeoutMs).toBe(12_000);
    expect(config.providers).toEqual([
      { name: 'groq', baseUrl: 'https://api.groq.com/openai/v1', apiKey: 'g' },
      {
        name: 'deepseek',
        baseUrl: 'https://api.deepseek.com/v1',
        apiKey: 'd',
        extraBody: { thinking: { type: 'disabled' } },
      },
    ]);
  });

  it('keeps the legacy AI_BASE_URL/AI_API_KEY working for Groq', () => {
    const config = loadAiConfig({
      AI_PROVIDER: 'groq',
      AI_BASE_URL: 'https://api.groq.com/openai/v1',
      AI_API_KEY: 'legacy',
    });
    expect(config.providers).toEqual([
      {
        name: 'groq',
        baseUrl: 'https://api.groq.com/openai/v1',
        apiKey: 'legacy',
      },
    ]);
  });

  it('does not invent keys and skips providers without one', () => {
    const config = loadAiConfig({});
    expect(config.provider).toBe('multi');
    expect(config.strategy).toBe('automatic');
    expect(config.providers).toEqual([]);
  });

  it('fails fast on an unknown provider or strategy', () => {
    expect(() => loadAiConfig({ AI_PROVIDER: 'apex' })).toThrow(/AI_PROVIDER/);
    expect(() => loadAiConfig({ AI_ROUTING_STRATEGY: 'random' })).toThrow(
      /AI_ROUTING_STRATEGY/,
    );
  });
});
