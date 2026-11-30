import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type {
  TermsRecipient,
  TermsRepository,
  TermsVersion,
} from '../../core/ports/terms-repository.js';
import { TermsService } from './terms.service.js';

const admin = { id: 'a1', role: 'ADMIN' } as AuthAccount;
const body = `## Serviço\n\n${'Texto dos termos. '.repeat(20)}`.trim();
const V1: TermsVersion = {
  version: 'terms-1',
  body,
  summary: 'Primeira versão.',
  publishedAt: '2026-11-01T00:00:00.000Z',
};

function setup(people: TermsRecipient[] = [], failFor: string[] = []) {
  let current: TermsVersion | null = V1;
  const noticed = new Map<string, boolean>();
  const repository: TermsRepository = {
    current: vi.fn(async () => current),
    history: vi.fn(async () => []),
    publish: vi.fn(async (_id, input) => {
      current = { ...V1, version: 'terms-2', ...input };
      return current;
    }),
    accept: vi.fn(async () => undefined),
    pendingNotices: vi.fn(async () =>
      people.filter((p) => !noticed.get(p.userId)),
    ),
    recordNotice: vi.fn(async (_v, userId, sent) => {
      if (sent) noticed.set(userId, true);
    }),
  };
  const mailer = {
    sendTermsUpdated: vi.fn(async ({ email }: { email: string }) => {
      if (failFor.includes(email)) throw new Error('smtp recusou');
    }),
  };
  return {
    service: new TermsService(repository, mailer),
    repository,
    mailer,
    noticed,
  };
}

describe('TermsService (BR-TERMS-001)', () => {
  it('publica uma versão nova com o resumo e começa o envio dos e-mails', async () => {
    const { service, repository, mailer } = setup([
      { userId: 'u1', email: 'a@x.test', name: 'Ana Souza' },
    ]);
    const result = await service.publish(admin, {
      body: body + '\n\nNova cláusula.',
      summary: 'Incluímos uma cláusula sobre conteúdo compartilhado.',
    });
    expect(result).toMatchObject({ version: 'terms-2', emailConfigured: true });
    expect(repository.publish).toHaveBeenCalledOnce();
    await vi.waitFor(() =>
      expect(mailer.sendTermsUpdated).toHaveBeenCalledOnce(),
    );
    expect(mailer.sendTermsUpdated).toHaveBeenCalledWith({
      email: 'a@x.test',
      name: 'Ana Souza',
      summary: 'Incluímos uma cláusula sobre conteúdo compartilhado.',
      version: 'terms-2',
    });
  });

  it('recusa texto igual ao vigente e dados inválidos, sem publicar', async () => {
    const { service, repository } = setup();
    await expect(
      service.publish(admin, { body, summary: 'Nada mudou de verdade.' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.publish(admin, { body: 'curto', summary: 'x' }),
    ).rejects.toMatchObject({ status: 400 });
    expect(repository.publish).not.toHaveBeenCalled();
  });

  it('a rodada manda um e-mail por pessoa, não repete e registra a falha para tentar de novo', async () => {
    const { service, mailer, repository, noticed } = setup(
      [
        { userId: 'u1', email: 'a@x.test', name: 'Ana' },
        { userId: 'u2', email: 'b@x.test', name: 'Bia' },
      ],
      ['b@x.test'],
    );
    expect(await service.notifyRound()).toBe(1);
    expect(repository.recordNotice).toHaveBeenCalledWith(
      'terms-1',
      'u2',
      false,
    );
    expect(noticed.has('u1')).toBe(true);
    expect(noticed.has('u2')).toBe(false);
    // Segunda rodada: só quem falhou é tentado de novo.
    await service.notifyRound();
    expect(mailer.sendTermsUpdated).toHaveBeenCalledTimes(3);
    expect(
      mailer.sendTermsUpdated.mock.calls.filter(
        ([m]) => m.email === 'a@x.test',
      ),
    ).toHaveLength(1);
  });

  it('só agenda a próxima rodada enquanto houver destinatários (sem timer ocioso)', async () => {
    vi.useFakeTimers();
    try {
      const idle = setup();
      await idle.service.notifyRound();
      expect(vi.getTimerCount()).toBe(0);
      const busy = setup([{ userId: 'u1', email: 'a@x.test', name: 'Ana' }]);
      await busy.service.notifyRound();
      expect(vi.getTimerCount()).toBe(1);
      busy.service.onApplicationShutdown();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sem SMTP o aviso fica só dentro do app e o painel é avisado', async () => {
    const { repository } = setup();
    const service = new TermsService(repository, null);
    expect(await service.notifyRound()).toBe(0);
    const result = await service.publish(admin, {
      body: body + '\n\nMais.',
      summary: 'Mudança de teste para o aviso.',
    });
    expect(result.emailConfigured).toBe(false);
  });

  it('aceitar grava o consentimento da versão vigente; sem termos publicados, 409', async () => {
    const { service, repository } = setup();
    await expect(
      service.accept({ id: 'u1', role: 'STUDENT' } as AuthAccount, {
        ipAddress: null,
        userAgent: 'ua',
      }),
    ).resolves.toEqual({ ok: true, version: 'terms-1' });
    expect(repository.accept).toHaveBeenCalledWith('u1', 'STUDENT', 'terms-1', {
      ipAddress: null,
      userAgent: 'ua',
    });
    vi.mocked(repository.current).mockResolvedValueOnce(null);
    await expect(
      service.accept({ id: 'u1', role: 'STUDENT' } as AuthAccount, {
        ipAddress: null,
        userAgent: null,
      }),
    ).rejects.toMatchObject({ status: 409 });
  });
});
