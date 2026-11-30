import { describe, expect, it } from 'vitest';
import { loadDevinConfig } from './devin-config.js';

describe('loadDevinConfig', () => {
  it('fica desligado por padrão', () => {
    expect(loadDevinConfig({})).toBeNull();
  });

  it('carrega uma configuração v3 com limites', () => {
    expect(
      loadDevinConfig({
        DEVIN_ENABLED: 'true',
        DEVIN_ORG_ID: 'org-apex',
        DEVIN_API_KEY: 'cog_secret',
        DEVIN_REPOSITORIES: 'gitlab.com/a/b, gitlab.com/a/c',
      }),
    ).toMatchObject({
      baseUrl: 'https://api.devin.ai',
      organizationId: 'org-apex',
      mode: 'lite',
      maxAcuLimit: 2,
      repositories: ['gitlab.com/a/b', 'gitlab.com/a/c'],
    });
  });

  it('rejeita chave legada', () => {
    expect(() =>
      loadDevinConfig({
        DEVIN_ENABLED: 'true',
        DEVIN_ORG_ID: 'org-apex',
        DEVIN_API_KEY: 'apk_legacy',
      }),
    ).toThrow('v3 service-user');
  });
});
