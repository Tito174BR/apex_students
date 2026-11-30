import { loadAgentConfig } from './agent-config.js';

const internalToken = 'internal-token';
const identitySecret = 'a'.repeat(32);
const configured = {
  RAG_INTERNAL_TOKEN: internalToken,
  AGENT_IDENTITY_SECRET: identitySecret,
};

describe('loadAgentConfig', () => {
  it('keeps the direct LLM flow when RAG_BASE_URL is empty', () => {
    expect(loadAgentConfig({ ...configured, RAG_BASE_URL: '  ' })).toBeNull();
  });

  it('accepts a RAG service base URL without an API version', () => {
    expect(
      loadAgentConfig({
        ...configured,
        RAG_BASE_URL: 'https://rag.example.test/',
      })?.ragBaseUrl,
    ).toBe('https://rag.example.test');
  });

  it.each(['/v1', '/v1/', '/v2', '/v12/'])(
    'rejects a versioned RAG base path (%s)',
    (path) => {
      expect(() =>
        loadAgentConfig({
          ...configured,
          RAG_BASE_URL: `https://rag.example.test${path}`,
        }),
      ).toThrow('RAG_BASE_URL must not include an API version path');
    },
  );
});
