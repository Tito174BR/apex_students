import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type {
  SupportMailer,
  SupportRepository,
  SupportTicketDetail,
} from '../../core/ports/support-repository.js';
import { SupportService } from './support.service.js';

const admin = { id: 'a0000000-0000-4000-8000-000000000001' } as AuthAccount;
const TICKET_ID = 'b0000000-0000-4000-8000-000000000002';

const ticket = (
  patch: Partial<SupportTicketDetail> = {},
): SupportTicketDetail => ({
  id: TICKET_ID,
  name: 'Ana',
  email: 'ana@exemplo.com',
  category: 'conta',
  subject: 'Login',
  status: 'OPEN',
  priority: 'NORMAL',
  plan: null,
  dueAt: null,
  overdue: false,
  createdAt: '2026-11-16T12:00:00.000Z',
  updatedAt: '2026-11-16T12:00:00.000Z',
  account: null,
  messages: [],
  ...patch,
});

function setup(
  options: {
    mailer?: SupportMailer | null;
    detail?: SupportTicketDetail | null;
  } = {},
) {
  const repository = {
    create: vi.fn().mockResolvedValue({
      id: 'abcdef12-0000-4000-8000-000000000000',
      createdAt: 'x',
    }),
    list: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    detail: vi
      .fn()
      .mockResolvedValue(
        options.detail === undefined ? ticket() : options.detail,
      ),
    reply: vi.fn().mockResolvedValue(true),
    setStatus: vi.fn().mockResolvedValue(true),
    counts: vi.fn().mockResolvedValue({ open: 2, overdue: 1 }),
  } satisfies SupportRepository;
  const service = new SupportService(repository, options.mailer ?? null);
  return { repository, service };
}

const body = {
  name: 'Ana Souza',
  email: 'ana@exemplo.com',
  category: 'lgpd',
  subject: 'Quero meus dados',
  message: 'Peço uma cópia dos meus dados pessoais.',
};

describe('SupportService.open', () => {
  it('grava o ticket e devolve o protocolo; LGPD ganha prazo', async () => {
    const { repository, service } = setup();
    const result = await service.open(body);
    expect(result).toEqual({ ok: true, protocol: 'ABCDEF12' });
    const [saved, dueAt] = repository.create.mock.calls[0]!;
    expect(saved.category).toBe('lgpd');
    expect(dueAt).toBeInstanceOf(Date);
  });

  it('assunto sem prazo grava dueAt nulo', async () => {
    const { repository, service } = setup();
    await service.open({ ...body, category: 'bug' });
    expect(repository.create.mock.calls[0]![1]).toBeNull();
  });

  it('corpo inválido vira 400', async () => {
    await expect(setup().service.open({})).rejects.toThrow('nome');
  });

  it('a armadilha de robôs finge sucesso e não grava', async () => {
    const { repository, service } = setup();
    const result = await service.open({ ...body, website: 'http://spam' });
    expect(result.ok).toBe(true);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('sem banco responde 503', async () => {
    const service = new SupportService(null);
    await expect(service.open(body)).rejects.toThrow('banco de dados');
  });
});

describe('SupportService (admin)', () => {
  it('lista com filtros válidos e ignora os inválidos', async () => {
    const { repository, service } = setup();
    await service.list(admin, {
      status: 'OPEN',
      category: 'x',
      q: '50%_',
      page: '2',
    });
    expect(repository.list).toHaveBeenCalledWith(admin.id, {
      status: 'OPEN',
      category: null,
      search: '50',
      page: { page: 2, pageSize: 20, offset: 20 },
    });
  });

  it('ticket inexistente ou id inválido', async () => {
    await expect(
      setup({ detail: null }).service.detail(admin, TICKET_ID),
    ).rejects.toThrow('não encontrado');
    await expect(setup().service.detail(admin, 'x')).rejects.toThrow(
      'inválido',
    );
  });

  it('responde por e-mail quando há SMTP e marca como enviada', async () => {
    const mailer = { sendReply: vi.fn().mockResolvedValue(undefined) };
    const { repository, service } = setup({ mailer });
    expect(
      await service.reply(admin, TICKET_ID, { body: 'Já resolvemos!' }),
    ).toEqual({ ok: true, emailed: true });
    expect(mailer.sendReply).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'ana@exemplo.com',
        body: 'Já resolvemos!',
      }),
    );
    expect(repository.reply).toHaveBeenCalledWith(
      admin.id,
      TICKET_ID,
      'Já resolvemos!',
      true,
    );
  });

  it('sem SMTP, ou se o envio falhar, a resposta fica guardada como não enviada', async () => {
    const semSmtp = setup();
    expect(
      await semSmtp.service.reply(admin, TICKET_ID, { body: 'Olá' }),
    ).toEqual({ ok: true, emailed: false });
    const mailer = {
      sendReply: vi.fn().mockRejectedValue(new Error('smtp fora')),
    };
    const falha = setup({ mailer });
    expect(
      await falha.service.reply(admin, TICKET_ID, { body: 'Olá' }),
    ).toEqual({ ok: true, emailed: false });
    expect(falha.repository.reply).toHaveBeenCalledWith(
      admin.id,
      TICKET_ID,
      'Olá',
      false,
    );
  });

  it('não responde ticket resolvido nem resposta vazia', async () => {
    const resolved = setup({ detail: ticket({ status: 'RESOLVED' }) });
    await expect(
      resolved.service.reply(admin, TICKET_ID, { body: 'Olá' }),
    ).rejects.toThrow('resolvido');
    await expect(
      setup().service.reply(admin, TICKET_ID, { body: ' ' }),
    ).rejects.toThrow('Escreva');
  });

  it('mudar a situação exige motivo', async () => {
    const { repository, service } = setup();
    await expect(
      service.setStatus(admin, TICKET_ID, { status: 'RESOLVED' }),
    ).rejects.toThrow('motivo');
    expect(
      await service.setStatus(admin, TICKET_ID, {
        status: 'RESOLVED',
        reason: 'Dúvida respondida',
      }),
    ).toEqual({ ok: true, status: 'RESOLVED' });
    expect(repository.setStatus).toHaveBeenCalledWith(
      admin.id,
      TICKET_ID,
      'RESOLVED',
      'Dúvida respondida',
    );
  });

  it('conta os abertos e atrasados', async () => {
    expect(await setup().service.counts(admin)).toEqual({
      open: 2,
      overdue: 1,
    });
  });
});
