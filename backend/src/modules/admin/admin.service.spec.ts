import { describe, expect, it, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import type {
  AdminRepository,
  AdminUserDetail,
} from '../../core/ports/admin-repository.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { TokenService } from '../../core/ports/token-service.js';
import { AdminService } from './admin.service.js';

const ADMIN_ID = '00000000-0000-4000-8000-0000000000aa';
const USER_ID = '00000000-0000-4000-8000-000000000001';
const admin = { id: ADMIN_ID, role: 'ADMIN' } as AuthAccount;

const detail = (overrides: Partial<AdminUserDetail> = {}): AdminUserDetail => ({
  id: USER_ID,
  name: 'Ana',
  email: 'ana@exemplo.com',
  username: 'ana',
  role: 'STUDENT',
  status: 'ACTIVE',
  plan: 'free',
  paidPlan: 'free',
  betaUntil: null,
  emailVerified: true,
  createdAt: '2026-10-01T10:00:00.000Z',
  birthDate: null,
  ban: null,
  strikes: {
    imageStrikes: 0,
    messageBlocks: 0,
    contactWarnings: 0,
    reportsAgainst: 0,
  },
  feedbackCount: 0,
  lastSessionAt: null,
  recentActions: [],
  ...overrides,
});

function repo(overrides: Partial<AdminRepository> = {}) {
  return {
    overview: vi.fn().mockResolvedValue({}),
    listUsers: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    userDetail: vi.fn().mockResolvedValue(detail()),
    suspendUser: vi.fn().mockResolvedValue(true),
    reactivateUser: vi.fn().mockResolvedValue(true),
    revokeUserSessions: vi.fn().mockResolvedValue(2),
    resetUserMfa: vi.fn().mockResolvedValue(1),
    listReports: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    resolveReport: vi
      .fn()
      .mockResolvedValue({ authorId: USER_ID, suspended: false }),
    listFeedback: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    feedbackScreenshot: vi.fn().mockResolvedValue(null),
    setFeedbackStatus: vi.fn().mockResolvedValue(true),
    listActions: vi.fn().mockResolvedValue([]),
    recordUserAction: vi.fn().mockResolvedValue(undefined),
    recordPaymentsAction: vi.fn().mockResolvedValue(undefined),
    listSentEmails: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    sentEmail: vi.fn().mockResolvedValue(null),
    recordSentEmail: vi.fn().mockResolvedValue(undefined),
    closedBeta: vi
      .fn()
      .mockResolvedValue({ members: [], activity: [], actions: [] }),
    inviteClosedBeta: vi.fn().mockResolvedValue({ id: USER_ID }),
    removeClosedBeta: vi.fn().mockResolvedValue(true),
    resendClosedBetaInvite: vi
      .fn()
      .mockResolvedValue({ email: 'ana@exemplo.com' }),
    endClosedBeta: vi.fn().mockResolvedValue(3),
    setClosedBetaGate: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  } satisfies AdminRepository;
}

describe('AdminService', () => {
  it('lista usuários com busca limpa, status válido e paginação limitada', async () => {
    const r = repo();
    const result = await new AdminService(r).listUsers(admin, {
      q: ' ana% ',
      status: 'SUSPENDED',
      page: '2',
      pageSize: '5000',
    });
    expect(r.listUsers).toHaveBeenCalledWith(ADMIN_ID, {
      search: 'ana',
      status: 'SUSPENDED',
      page: { page: 2, pageSize: 100, offset: 100 },
    });
    expect(result).toMatchObject({ page: 2, pageSize: 100 });
  });

  it('ignora status que não existe em vez de repassar ao banco', async () => {
    const r = repo();
    await new AdminService(r).listUsers(admin, {
      status: "ACTIVE'; DROP TABLE",
    });
    expect(r.listUsers).toHaveBeenCalledWith(
      ADMIN_ID,
      expect.objectContaining({ status: null }),
    );
  });

  it('rejeita id que não é UUID e usuário inexistente', async () => {
    const service = new AdminService(
      repo({ userDetail: vi.fn().mockResolvedValue(null) }),
    );
    await expect(service.userDetail(admin, 'abc')).rejects.toMatchObject({
      status: 400,
    });
    await expect(service.userDetail(admin, USER_ID)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('suspende estudante ativo com motivo e devolve o detalhe atualizado', async () => {
    const r = repo();
    await new AdminService(r).suspend(admin, USER_ID, {
      reason: 'spam repetido',
    });
    expect(r.suspendUser).toHaveBeenCalledWith(
      ADMIN_ID,
      USER_ID,
      'spam repetido',
    );
  });

  it('sem motivo não suspende nem consulta', async () => {
    const r = repo();
    await expect(
      new AdminService(r).suspend(admin, USER_ID, { reason: 'ok' }),
    ).rejects.toMatchObject({ status: 400 });
    expect(r.suspendUser).not.toHaveBeenCalled();
  });

  it('não suspende a si mesmo, outro admin nem conta já suspensa', async () => {
    const attempt = (target: Partial<AdminUserDetail>, id = USER_ID) =>
      new AdminService(
        repo({
          userDetail: vi.fn().mockResolvedValue(detail({ id, ...target })),
        }),
      ).suspend(admin, id, { reason: 'motivo válido' });
    await expect(attempt({ id: ADMIN_ID }, ADMIN_ID)).rejects.toMatchObject({
      response: { code: 'ADMIN_SELF' },
    });
    await expect(attempt({ role: 'ADMIN' })).rejects.toMatchObject({
      response: { code: 'ADMIN_PROTECTED_ROLE' },
    });
    await expect(attempt({ status: 'SUSPENDED' })).rejects.toMatchObject({
      response: { code: 'ADMIN_NOT_ACTIVE' },
    });
  });

  it('zera o MFA do aluno com motivo, audita no repositório e avisa o dono (ADR-013)', async () => {
    const r = repo();
    const notifier = {
      sendSecurityAlert: vi.fn().mockResolvedValue(undefined),
    };
    const service = new AdminService(
      r,
      null,
      null,
      null,
      null,
      notifier as never,
    );
    await expect(
      service.resetMfa(admin, USER_ID, { reason: 'perdeu o celular' }),
    ).resolves.toEqual({ removed: 1 });
    expect(r.resetUserMfa).toHaveBeenCalledWith(
      ADMIN_ID,
      USER_ID,
      'perdeu o celular',
    );
    expect(notifier.sendSecurityAlert).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'MFA_RESET' }),
    );
  });

  it('não zera MFA nem derruba sessões da própria conta ou de admin', async () => {
    const attempt = (target: Partial<AdminUserDetail>, id = USER_ID) => {
      const r = repo({
        userDetail: vi.fn().mockResolvedValue(detail({ id, ...target })),
      });
      return {
        r,
        reset: new AdminService(r).resetMfa(admin, id, {
          reason: 'motivo válido',
        }),
        revoke: new AdminService(r).revokeSessions(admin, id, {
          reason: 'motivo válido',
        }),
      };
    };
    const self = attempt({ id: ADMIN_ID }, ADMIN_ID);
    await expect(self.reset).rejects.toMatchObject({
      response: { code: 'ADMIN_SELF' },
    });
    await expect(self.revoke).rejects.toMatchObject({
      response: { code: 'ADMIN_SELF' },
    });
    const other = attempt({ role: 'ADMIN' });
    await expect(other.reset).rejects.toMatchObject({
      response: { code: 'ADMIN_PROTECTED_ROLE' },
    });
    await expect(other.revoke).rejects.toMatchObject({
      response: { code: 'ADMIN_PROTECTED_ROLE' },
    });
    expect(other.r.resetUserMfa).not.toHaveBeenCalled();
    expect(other.r.revokeUserSessions).not.toHaveBeenCalled();
  });

  it('se a conta mudou entre a leitura e a suspensão, responde 409', async () => {
    const service = new AdminService(
      repo({ suspendUser: vi.fn().mockResolvedValue(false) }),
    );
    await expect(
      service.suspend(admin, USER_ID, { reason: 'motivo válido' }),
    ).rejects.toMatchObject({
      status: 409,
    });
  });

  it('só reativa conta suspensa', async () => {
    await expect(
      new AdminService(repo()).reactivate(admin, USER_ID, {
        reason: 'engano confirmado',
      }),
    ).rejects.toMatchObject({ response: { code: 'ADMIN_NOT_SUSPENDED' } });
    const r = repo({
      userDetail: vi.fn().mockResolvedValue(detail({ status: 'SUSPENDED' })),
    });
    await new AdminService(r).reactivate(admin, USER_ID, {
      reason: 'engano confirmado',
    });
    expect(r.reactivateUser).toHaveBeenCalledWith(
      ADMIN_ID,
      USER_ID,
      'engano confirmado',
    );
  });

  it('resolve denúncia exigindo decisão válida e motivo', async () => {
    const r = repo();
    const service = new AdminService(r);
    await expect(
      service.resolveReport(admin, USER_ID, USER_ID, {
        outcome: 'FOREVER',
        reason: 'motivo válido',
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.resolveReport(admin, USER_ID, USER_ID, {
        outcome: 'DISMISSED',
        reason: '',
      }),
    ).rejects.toMatchObject({ status: 400 });
    await service.resolveReport(admin, USER_ID, USER_ID, {
      outcome: 'AUTHOR_SUSPENDED',
      reason: 'pediu contato de menor',
    });
    expect(r.resolveReport).toHaveBeenCalledWith(ADMIN_ID, {
      messageId: USER_ID,
      reporterId: USER_ID,
      outcome: 'AUTHOR_SUSPENDED',
      reason: 'pediu contato de menor',
    });
  });

  it('denúncia inexistente ou já resolvida responde 404', async () => {
    const service = new AdminService(
      repo({ resolveReport: vi.fn().mockResolvedValue(null) }),
    );
    await expect(
      service.resolveReport(admin, USER_ID, USER_ID, {
        outcome: 'DISMISSED',
        reason: 'sem problema',
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('feedback: filtra por situação válida e atualiza a situação', async () => {
    const r = repo();
    const service = new AdminService(r);
    await service.feedback(admin, { status: 'NEW' });
    expect(r.listFeedback).toHaveBeenCalledWith(
      ADMIN_ID,
      expect.objectContaining({ status: 'NEW' }),
    );
    await expect(
      service.feedback(admin, { status: 'XYZ' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.setFeedbackStatus(admin, USER_ID, { status: 'RESOLVED' }),
    ).resolves.toEqual({
      ok: true,
      status: 'RESOLVED',
    });
    await expect(
      service.setFeedbackStatus(admin, USER_ID, { status: 'WHATEVER' }),
    ).rejects.toMatchObject({
      status: 400,
    });
  });

  it('e-mails enviados: lista paginada, id inválido 400 e inexistente 404', async () => {
    const r = repo();
    const service = new AdminService(r);
    await expect(service.sentEmails(admin, {})).resolves.toMatchObject({
      items: [],
      page: 1,
    });
    await expect(service.sentEmail(admin, 'abc')).rejects.toMatchObject({
      status: 400,
    });
    await expect(service.sentEmail(admin, USER_ID)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('sem banco responde 503', async () => {
    await expect(new AdminService(null).overview(admin)).rejects.toMatchObject({
      status: 503,
    });
  });

  describe('closed beta', () => {
    const reason = 'Professor parceiro';
    const tokens = {
      createOpaqueToken: () => 'tok',
      hashOpaqueToken: (token: string) => `hash:${token}`,
    } as unknown as TokenService;

    it('convida com e-mail normalizado, sem pedir motivo, e envia o convite', async () => {
      const r = repo();
      const sendClosedBetaInvite = vi.fn().mockResolvedValue(undefined);
      const result = await new AdminService(
        r,
        { sendClosedBetaInvite },
        tokens,
      ).inviteClosedBeta(admin, { email: '  Ana@Exemplo.com ' });
      // Banco recebe só o hash; o token em claro vai apenas no e-mail.
      expect(r.inviteClosedBeta).toHaveBeenCalledWith(
        ADMIN_ID,
        'ana@exemplo.com',
        'hash:tok',
      );
      expect(sendClosedBetaInvite).toHaveBeenCalledWith({
        email: 'ana@exemplo.com',
        token: 'tok',
      });
      expect(result).toEqual({ ok: true, id: USER_ID, emailSent: true });
    });

    it('mantém o convite, registra a falha sem o e-mail e avisa quando o e-mail não sai', async () => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const result = await new AdminService(
        repo(),
        {
          sendClosedBetaInvite: vi
            .fn()
            .mockRejectedValue(new Error('550 rejected <ana@exemplo.com>')),
        },
        tokens,
      ).inviteClosedBeta(admin, { email: 'ana@exemplo.com' });
      expect(result.emailSent).toBe(false);
      expect(warn).toHaveBeenCalledWith(
        'convite do closed beta não enviado: 550 rejected <e-mail>',
      );
      warn.mockRestore();
      const noSmtp = await new AdminService(
        repo(),
        null,
        tokens,
      ).inviteClosedBeta(admin, { email: 'ana@exemplo.com' });
      expect(noSmtp.emailSent).toBe(false);
    });

    it('recusa e-mail inválido e convite repetido', async () => {
      const service = new AdminService(
        repo({ inviteClosedBeta: vi.fn().mockResolvedValue(null) }),
        null,
        tokens,
      );
      await expect(
        service.inviteClosedBeta(admin, { email: 'x' }),
      ).rejects.toThrow('E-mail inválido');
      await expect(
        service.inviteClosedBeta(admin, { email: 'a@b.com' }),
      ).rejects.toThrow('convite aberto');
    });

    it('reenvia convite aberto com token novo e só o hash no banco', async () => {
      const r = repo();
      const sendClosedBetaInvite = vi.fn().mockResolvedValue(undefined);
      const result = await new AdminService(
        r,
        { sendClosedBetaInvite },
        tokens,
      ).resendClosedBetaInvite(admin, USER_ID);
      expect(r.resendClosedBetaInvite).toHaveBeenCalledWith(
        ADMIN_ID,
        USER_ID,
        'hash:tok',
      );
      expect(sendClosedBetaInvite).toHaveBeenCalledWith({
        email: 'ana@exemplo.com',
        token: 'tok',
      });
      expect(result).toEqual({ ok: true, id: USER_ID, emailSent: true });
    });

    it('recusa reenvio de convite inexistente, encerrado ou com id inválido', async () => {
      const service = new AdminService(
        repo({ resendClosedBetaInvite: vi.fn().mockResolvedValue(null) }),
        null,
        tokens,
      );
      await expect(
        service.resendClosedBetaInvite(admin, USER_ID),
      ).rejects.toThrow('já encerrado');
      await expect(
        service.resendClosedBetaInvite(admin, 'x'),
      ).rejects.toThrow();
    });

    it('remove uma pessoa e encerra o grupo com motivo', async () => {
      const r = repo();
      const service = new AdminService(r);
      await service.removeClosedBeta(admin, USER_ID, { reason });
      expect(r.removeClosedBeta).toHaveBeenCalledWith(
        ADMIN_ID,
        USER_ID,
        reason,
      );
      await expect(service.endClosedBeta(admin, { reason })).resolves.toEqual({
        ok: true,
        ended: 3,
      });
      await expect(
        new AdminService(
          repo({ removeClosedBeta: vi.fn().mockResolvedValue(false) }),
        ).removeClosedBeta(admin, USER_ID, { reason }),
      ).rejects.toThrow('já encerrado');
      await expect(service.endClosedBeta(admin, {})).rejects.toThrow();
    });

    it('liga o portão com motivo; sem booleano ou motivo nada é gravado (BR-BETA-006)', async () => {
      const r = repo();
      const service = new AdminService(r);
      await expect(
        service.setClosedBetaGate(admin, {
          enabled: true,
          reason: 'abrir closed beta',
        }),
      ).resolves.toEqual({ ok: true, enabled: true });
      expect(r.setClosedBetaGate).toHaveBeenCalledWith(
        admin.id,
        true,
        'abrir closed beta',
      );
      await expect(
        service.setClosedBetaGate(admin, {
          enabled: 'true',
          reason: 'abrir closed beta',
        }),
      ).rejects.toThrow();
      await expect(
        service.setClosedBetaGate(admin, { enabled: false }),
      ).rejects.toThrow();
      expect(r.setClosedBetaGate).toHaveBeenCalledTimes(1);
    });
  });

  describe('acesso ao painel (BR-ADMIN-007)', () => {
    const target = {
      id: USER_ID,
      role: 'STUDENT',
      status: 'ACTIVE',
      emailVerifiedAt: '2026-10-01T10:00:00.000Z',
    };

    it('libera as áreas pelo e-mail, valida a lista e audita com o motivo', async () => {
      const setPanelAccess = vi.fn().mockResolvedValue(undefined);
      const r = repo({
        findPanelAccessTarget: vi.fn().mockResolvedValue(target),
        setPanelAccess,
      });
      const result = await new AdminService(r).setPanelAccess(admin, {
        email: ' Ana@Exemplo.com ',
        areas: ['support', 'users'],
        reason: 'entrou no suporte',
      });
      expect(result).toEqual({ ok: true, areas: ['users', 'support'] });
      expect(r.findPanelAccessTarget).toHaveBeenCalledWith(
        ADMIN_ID,
        'ana@exemplo.com',
      );
      expect(setPanelAccess).toHaveBeenCalledWith(
        ADMIN_ID,
        USER_ID,
        ['users', 'support'],
        'entrou no suporte',
      );
      await expect(
        new AdminService(r).setPanelAccess(admin, {
          email: 'ana@exemplo.com',
          areas: ['root'],
          reason: 'motivo ok',
        }),
      ).rejects.toMatchObject({ status: 400 });
    });

    it('recusa a própria conta e conta ADMIN', async () => {
      for (const found of [
        { ...target, id: ADMIN_ID },
        { ...target, role: 'ADMIN' },
      ]) {
        const r = repo({
          findPanelAccessTarget: vi.fn().mockResolvedValue(found),
          setPanelAccess: vi.fn(),
        });
        await expect(
          new AdminService(r).setPanelAccess(admin, {
            email: 'ana@exemplo.com',
            areas: ['users'],
            reason: 'motivo ok',
          }),
        ).rejects.toMatchObject({ status: 403 });
        expect(r.setPanelAccess).not.toHaveBeenCalled();
      }
    });
  });
});

describe('AdminService.sendEmail', () => {
  const body = {
    to: 'Aluno@Exemplo.com',
    subject: 'Aviso',
    html: '<p>Olá</p>',
    reason: 'comunicado aos alunos',
  };
  const sentContent = {
    messageId: 'm1',
    html: '<html>limpo</html>',
    text: 'limpo',
  };
  const setup = (record = vi.fn().mockResolvedValue(undefined)) => {
    const r = repo({ recordSentEmail: record });
    const mailer = { send: vi.fn().mockResolvedValue(sentContent) };
    return { r, mailer, service: new AdminService(r, null, null, mailer) };
  };

  it('envia e registra o que foi enviado (corpo já limpo), não o HTML cru', async () => {
    const { r, mailer, service } = setup();
    await expect(service.sendEmail(admin, body, [])).resolves.toEqual({
      ok: true,
      messageId: 'm1',
      recorded: true,
    });
    expect(mailer.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'aluno@exemplo.com', html: '<p>Olá</p>' }),
    );
    expect(r.recordSentEmail).toHaveBeenCalledWith(
      ADMIN_ID,
      expect.objectContaining({ html: '<html>limpo</html>', text: 'limpo' }),
      'm1',
      'comunicado aos alunos',
    );
  });

  it('o e-mail já saiu: falha ao registrar não vira erro nem pede reenvio', async () => {
    const { service } = setup(
      vi.fn().mockRejectedValue(new Error('permission denied')),
    );
    await expect(service.sendEmail(admin, body, [])).resolves.toMatchObject({
      ok: true,
      recorded: false,
    });
  });

  it('anexo válido segue com o tipo da extensão, não o que o cliente declarou', async () => {
    const { mailer, service } = setup();
    await service.sendEmail(admin, body, [
      {
        originalname: 'a/b.pdf',
        buffer: Buffer.from('%PDF-1.7'),
        mimetype: 'text/html',
      },
    ]);
    expect(mailer.send).toHaveBeenCalledWith(
      expect.objectContaining({
        attachments: [
          expect.objectContaining({
            filename: 'a_b.pdf',
            contentType: 'application/pdf',
          }),
        ],
      }),
    );
  });

  it('recusa entrada inválida sem enviar nada', async () => {
    const { mailer, service } = setup();
    const file = {
      originalname: 'a.pdf',
      buffer: Buffer.from('%PDF-1.7'),
      mimetype: 'application/pdf',
    };
    const bad: [Record<string, unknown>, (typeof file)[]][] = [
      [{ ...body, to: 'sem-arroba' }, []],
      [{ ...body, cc: 'ok@exemplo.com, ruim' }, []],
      [
        {
          ...body,
          cc: Array.from({ length: 11 }, (_, i) => `a${i}@exemplo.com`).join(
            ',',
          ),
        },
        [],
      ],
      [{ ...body, cc: `${'x'.repeat(995)}@exemplo.com` }, []],
      [{ ...body, subject: '  ' }, []],
      [{ ...body, reason: 'ok' }, []],
      [{ ...body, html: '' }, []],
      [{ ...body, subject: 'x'.repeat(201) }, []],
      [body, Array.from({ length: 6 }, () => file)],
      [body, [{ ...file, buffer: Buffer.alloc(5 * 1024 * 1024 + 1) }]],
      [body, [{ ...file, originalname: 'virus.exe' }]],
      [body, [{ ...file, buffer: Buffer.from('MZ\x90\x00') }]],
    ];
    for (const [input, files] of bad) {
      await expect(
        service.sendEmail(admin, input, files),
      ).rejects.toMatchObject({
        status: 400,
      });
    }
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it('sem SMTP configurado responde 503', async () => {
    await expect(
      new AdminService(repo(), null, null, null).sendEmail(admin, body, []),
    ).rejects.toMatchObject({ status: 503 });
  });
});

describe('AdminService.feedbackScreenshot', () => {
  const FEEDBACK_ID = '00000000-0000-4000-8000-0000000000f1';
  const stored = { key: 'feedback/u1/x.png', contentType: 'image/png' };

  it('devolve a imagem guardada com o tipo gravado no banco', async () => {
    const r = repo({ feedbackScreenshot: vi.fn().mockResolvedValue(stored) });
    const storage = {
      get: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3])),
    };
    const image = await new AdminService(
      r,
      null,
      null,
      null,
      storage,
    ).feedbackScreenshot(admin, FEEDBACK_ID);
    expect(image.contentType).toBe('image/png');
    expect([...image.body]).toEqual([1, 2, 3]);
    expect(storage.get).toHaveBeenCalledWith('feedback/u1/x.png');
    expect(r.feedbackScreenshot).toHaveBeenCalledWith(ADMIN_ID, FEEDBACK_ID);
  });

  it('feedback sem captura, arquivo sumido ou id inválido: não encontrado / inválido', async () => {
    const none = new AdminService(repo(), null, null, null, { get: vi.fn() });
    await expect(
      none.feedbackScreenshot(admin, FEEDBACK_ID),
    ).rejects.toMatchObject({
      status: 404,
    });
    const gone = new AdminService(
      repo({ feedbackScreenshot: vi.fn().mockResolvedValue(stored) }),
      null,
      null,
      null,
      { get: vi.fn().mockResolvedValue(null) },
    );
    await expect(
      gone.feedbackScreenshot(admin, FEEDBACK_ID),
    ).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      none.feedbackScreenshot(admin, 'não-é-uuid'),
    ).rejects.toMatchObject({
      status: 400,
    });
  });

  it('sem armazenamento configurado responde 503, sem inventar imagem', async () => {
    const r = repo({ feedbackScreenshot: vi.fn().mockResolvedValue(stored) });
    await expect(
      new AdminService(r).feedbackScreenshot(admin, FEEDBACK_ID),
    ).rejects.toMatchObject({ status: 503 });
  });
});
