import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { DevinAgent } from '../../core/ports/devin-agent.js';
import type { DevinJobRepository } from '../../core/ports/devin-job-repository.js';
import { AdminDevinService, mapDevinStatus } from './admin-devin.service.js';

const admin = { id: '00000000-0000-4000-8000-0000000000aa' } as AuthAccount;
const snapshot = {
  sessionId: 'devin-123',
  url: 'https://app.devin.ai/sessions/123',
  status: 'running',
  statusDetail: 'working',
  acusConsumed: 0.25,
  structuredOutput: null,
  pullRequests: [],
};

describe('AdminDevinService', () => {
  it('persiste antes de criar a sessão e atualiza o identificador remoto', async () => {
    const repository = {
      create: vi.fn(async (input) => ({ id: input.id })),
      updateRemote: vi.fn(async (_admin, id, patch) => ({ id, ...patch })),
    } as unknown as DevinJobRepository;
    const agent = {
      createSession: vi.fn(async () => snapshot),
    } as unknown as DevinAgent;
    const service = new AdminDevinService(repository, agent);
    await expect(
      service.create(admin, {
        kind: 'RESEARCH',
        title: 'Analisar material',
        instructions: 'Analise o material e identifique lacunas educacionais.',
        reason: 'Revisão editorial',
      }),
    ).resolves.toMatchObject({
      remoteSessionId: 'devin-123',
      status: 'RUNNING',
    });
    expect(repository.create).toHaveBeenCalledBefore(
      agent.createSession as never,
    );
  });

  it('falha fechado quando a integração está desligada', async () => {
    const service = new AdminDevinService(null, null);
    await expect(service.list(admin, undefined)).rejects.toMatchObject({
      code: 'UNAVAILABLE',
    });
  });
});

describe('mapDevinStatus', () => {
  it('representa espera por aprovação sem fingir conclusão', () => {
    expect(
      mapDevinStatus({ ...snapshot, statusDetail: 'waiting_for_approval' }),
    ).toBe('WAITING');
  });

  it('representa saída final', () => {
    expect(
      mapDevinStatus({ ...snapshot, status: 'exit', statusDetail: 'finished' }),
    ).toBe('SUCCEEDED');
  });

  it('considera finished final mesmo antes da sessão trocar para exit', () => {
    expect(mapDevinStatus({ ...snapshot, statusDetail: 'finished' })).toBe(
      'SUCCEEDED',
    );
  });
});
