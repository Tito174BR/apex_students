import { describe, expect, it, vi } from 'vitest';
import { DevinApiClient } from './devin-api.client.js';
import type { DevinConfig } from '../../platform/config/devin-config.js';

const config: DevinConfig = {
  baseUrl: 'https://api.devin.ai',
  organizationId: 'org-apex',
  apiKey: 'cog_secret',
  timeoutMs: 1_000,
  mode: 'lite',
  maxAcuLimit: 2,
  repositories: ['gitlab.com/apex/app-estudantes'],
  securityProfileId: null,
};

describe('DevinApiClient', () => {
  it('cria sessão v3 com aprovação e orçamento protegidos', async () => {
    const request = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            session_id: 'devin-123',
            url: 'https://app.devin.ai/sessions/123',
            status: 'new',
            status_detail: null,
            acus_consumed: 0,
            pull_requests: [],
          }),
          { status: 200 },
        ),
    );
    const client = new DevinApiClient(config, request as typeof fetch);
    await expect(
      client.createSession({
        kind: 'ENGINEERING_TASK',
        title: 'Revisar backend',
        prompt:
          'Revise o contrato e apresente evidências dos problemas encontrados.',
      }),
    ).resolves.toMatchObject({ sessionId: 'devin-123', status: 'new' });

    const [url, init] = request.mock.calls[0]!;
    expect(url).toBe('https://api.devin.ai/v3/organizations/org-apex/sessions');
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      bypass_approval: false,
      resumable: false,
      max_acu_limit: 2,
      repos: ['gitlab.com/apex/app-estudantes'],
      structured_output_required: true,
    });
    expect(JSON.stringify(init?.headers)).not.toContain('apk_');
  });

  it('não devolve o token quando a API falha', async () => {
    const request = vi.fn(
      async () =>
        new Response(JSON.stringify({ title: 'Forbidden' }), { status: 403 }),
    );
    const client = new DevinApiClient(config, request as typeof fetch);
    await expect(client.getSession('devin-123')).rejects.toThrow(
      'Devin API 403: Forbidden',
    );
  });
});
