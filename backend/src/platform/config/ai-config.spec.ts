import { loadAiConfig } from './ai-config.js';

describe('loadAiConfig', () => {
  it('normalizes URL and reads explicit settings', () => {
    expect(
      loadAiConfig({
        AI_PROVIDER: 'apex',
        AI_BASE_URL: 'https://example.test/v1/',
        AI_API_KEY: 'secret',
        AI_MODEL: 'model-a',
        AI_TIMEOUT_MS: '12000',
      }),
    ).toEqual({
      provider: 'apex',
      baseUrl: 'https://example.test/v1',
      apiKey: 'secret',
      model: 'model-a',
      timeoutMs: 12_000,
    });
  });

  it('does not invent an API key', () => {
    expect(loadAiConfig({}).apiKey).toBeUndefined();
  });
});
