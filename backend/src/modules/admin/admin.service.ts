import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Inject,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ATTACHMENT_EXTENSIONS_LABEL,
  attachmentContentType,
  safeAttachmentName,
} from '../../core/admin/email-attachment.js';
import {
  canReactivate,
  canResetSecurity,
  canSuspend,
  cleanSearch,
  readPage,
  validateFeedbackStatus,
  validateReason,
  validateReportOutcome,
} from '../../core/admin/admin-policy.js';
import {
  ADMIN_REPOSITORY,
  CLOSED_BETA_MAILER,
  ADMIN_EMAIL_MAILER,
  type AdminEmailMailer,
  type AdminOutgoingEmail,
  type AdminRepository,
  type ClosedBetaMailer,
} from '../../core/ports/admin-repository.js';
import { normalizeEmail } from '../../core/identity/auth-policy.js';
import { safeJobError } from '../../core/jobs/job-policy.js';
import {
  PANEL_AREAS,
  PANEL_AREA_LABELS,
  canGrantPanelAccess,
  validatePanelAreas,
} from '../../core/admin/panel-access.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import {
  ACCOUNT_NOTIFIER,
  type AccountNotifier,
  type SecurityAlertEvent,
} from '../../core/ports/account-notifier.js';
import {
  OBJECT_STORAGE,
  type ObjectStorage,
} from '../../core/ports/object-storage.js';
import {
  TOKEN_SERVICE,
  type TokenService,
} from '../../core/ports/token-service.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';

const USER_STATUSES = ['PENDING', 'ACTIVE', 'SUSPENDED', 'DELETED'];

function uuid(value: string, what: string): string {
  if (!UUID_PATTERN.test(value))
    throw new BadRequestException(`${what} inválido.`);
  return value;
}

function reasonOf(body: Record<string, unknown>): string {
  try {
    return validateReason(body.reason);
  } catch (error) {
    throw new BadRequestException((error as Error).message);
  }
}

const MAX_EMAIL_CC = 10;

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    @Inject(ADMIN_REPOSITORY)
    private readonly repository: AdminRepository | null,
    @Inject(CLOSED_BETA_MAILER)
    private readonly closedBetaMailer: ClosedBetaMailer | null = null,
    @Inject(TOKEN_SERVICE)
    private readonly tokens: TokenService | null = null,
    @Inject(ADMIN_EMAIL_MAILER)
    private readonly emailMailer: AdminEmailMailer | null = null,
    @Inject(OBJECT_STORAGE)
    private readonly storage: Pick<ObjectStorage, 'get'> | null = null,
    @Inject(ACCOUNT_NOTIFIER)
    private readonly notifier: AccountNotifier | null = null,
  ) {}

  async overview(admin: AuthAccount) {
    return this.repo().overview(admin.id);
  }

  async listUsers(
    admin: AuthAccount,
    query: {
      q?: unknown;
      status?: unknown;
      page?: unknown;
      pageSize?: unknown;
    },
  ) {
    const page = readPage(query);
    const status =
      typeof query.status === 'string' && USER_STATUSES.includes(query.status)
        ? query.status
        : null;
    const result = await this.repo().listUsers(admin.id, {
      search: cleanSearch(query.q),
      status,
      page,
    });
    return { ...result, page: page.page, pageSize: page.pageSize };
  }

  async userDetail(admin: AuthAccount, id: string) {
    const detail = await this.repo().userDetail(admin.id, uuid(id, 'Usuário'));
    if (!detail) throw new NotFoundException('Usuário não encontrado.');
    return detail;
  }

  async suspend(admin: AuthAccount, id: string, body: Record<string, unknown>) {
    const reason = reasonOf(body);
    const target = await this.userDetail(admin, id);
    const decision = canSuspend({
      actorId: admin.id,
      target: { id: target.id, role: target.role, status: target.status },
    });
    if (!decision.ok) this.refuse(decision.reason);
    if (!(await this.repo().suspendUser(admin.id, target.id, reason))) {
      throw new ConflictException('A conta mudou e não pôde ser suspensa.');
    }
    return this.userDetail(admin, target.id);
  }

  async reactivate(
    admin: AuthAccount,
    id: string,
    body: Record<string, unknown>,
  ) {
    const reason = reasonOf(body);
    const target = await this.userDetail(admin, id);
    const decision = canReactivate({ status: target.status });
    if (!decision.ok) this.refuse(decision.reason);
    if (!(await this.repo().reactivateUser(admin.id, target.id, reason))) {
      throw new ConflictException('A conta mudou e não pôde ser reativada.');
    }
    return this.userDetail(admin, target.id);
  }

  /** Derruba todas as sessões do aluno (ADR-013). */
  async revokeSessions(
    admin: AuthAccount,
    id: string,
    body: Record<string, unknown>,
  ) {
    const reason = reasonOf(body);
    const target = await this.securityTarget(admin, id);
    const revoked = await this.repo().revokeUserSessions(
      admin.id,
      target.id,
      reason,
    );
    this.alert(target, 'SESSIONS_REVOKED');
    return { revoked };
  }

  /** Zera o segundo fator (aluno perdeu o aparelho e os códigos) e derruba as sessões (ADR-013). */
  async resetMfa(
    admin: AuthAccount,
    id: string,
    body: Record<string, unknown>,
  ) {
    const reason = reasonOf(body);
    const target = await this.securityTarget(admin, id);
    const removed = await this.repo().resetUserMfa(admin.id, target.id, reason);
    this.alert(target, 'MFA_RESET');
    return { removed };
  }

  private async securityTarget(admin: AuthAccount, id: string) {
    const target = await this.userDetail(admin, id);
    const decision = canResetSecurity({
      actorId: admin.id,
      target: { id: target.id, role: target.role },
    });
    if (!decision.ok) {
      throw new ForbiddenException({
        code: `ADMIN_${decision.reason}`,
        message:
          decision.reason === 'SELF'
            ? 'Use a sua própria tela de segurança para isso.'
            : 'Contas de admin e do serviço não mudam por esta ação do painel.',
      });
    }
    return target;
  }

  /** Aviso ao dono; falha de e-mail não desfaz a ação já auditada. */
  private alert(
    target: { email: string; name: string },
    event: SecurityAlertEvent,
  ) {
    this.notifier
      ?.sendSecurityAlert({ email: target.email, name: target.name, event })
      .catch((error: unknown) =>
        this.logger.warn(
          `Aviso de segurança ${event} não saiu: ${safeJobError(error)}`,
        ),
      );
  }

  async reports(
    admin: AuthAccount,
    query: { resolved?: unknown; page?: unknown; pageSize?: unknown },
  ) {
    const page = readPage(query);
    const result = await this.repo().listReports(admin.id, {
      open: query.resolved !== 'true',
      page,
    });
    return { ...result, page: page.page, pageSize: page.pageSize };
  }

  async resolveReport(
    admin: AuthAccount,
    messageId: string,
    reporterId: string,
    body: Record<string, unknown>,
  ) {
    let outcome;
    try {
      outcome = validateReportOutcome(body.outcome);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    const resolved = await this.repo().resolveReport(admin.id, {
      messageId: uuid(messageId, 'Mensagem'),
      reporterId: uuid(reporterId, 'Denunciante'),
      outcome,
      reason: reasonOf(body),
    });
    if (!resolved) {
      throw new NotFoundException('Denúncia não encontrada ou já resolvida.');
    }
    return { ok: true as const, ...resolved };
  }

  async feedback(
    admin: AuthAccount,
    query: { status?: unknown; page?: unknown; pageSize?: unknown },
  ) {
    const page = readPage(query);
    let status = null;
    if (query.status !== undefined && query.status !== '') {
      try {
        status = validateFeedbackStatus(query.status);
      } catch (error) {
        throw new BadRequestException((error as Error).message);
      }
    }
    const result = await this.repo().listFeedback(admin.id, { status, page });
    return { ...result, page: page.page, pageSize: page.pageSize };
  }

  async setFeedbackStatus(
    admin: AuthAccount,
    id: string,
    body: Record<string, unknown>,
  ) {
    let status;
    try {
      status = validateFeedbackStatus(body.status);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    if (
      !(await this.repo().setFeedbackStatus(
        admin.id,
        uuid(id, 'Feedback'),
        status,
      ))
    ) {
      throw new NotFoundException('Feedback não encontrado.');
    }
    return { ok: true as const, status };
  }

  /** Imagem anexada ao feedback (só a equipe com a área "feedback"; o aluno anexa pelo reporte). */
  async feedbackScreenshot(admin: AuthAccount, id: string) {
    const stored = await this.repo().feedbackScreenshot(
      admin.id,
      uuid(id, 'Feedback'),
    );
    if (!stored) throw new NotFoundException('Captura de tela não encontrada.');
    if (!this.storage)
      throw new ServiceUnavailableException(
        'O armazenamento de arquivos não está configurado.',
      );
    const body = await this.storage.get(stored.key);
    if (!body) throw new NotFoundException('Captura de tela não encontrada.');
    return { contentType: stored.contentType, body: Buffer.from(body) };
  }

  async sentEmails(
    admin: AuthAccount,
    query: { page?: unknown; pageSize?: unknown },
  ) {
    const page = readPage(query);
    const result = await this.repo().listSentEmails(admin.id, page);
    return { ...result, page: page.page, pageSize: page.pageSize };
  }

  async sentEmail(admin: AuthAccount, id: string) {
    const email = await this.repo().sentEmail(admin.id, uuid(id, 'E-mail'));
    if (!email) throw new NotFoundException('E-mail não encontrado.');
    return email;
  }

  async sendEmail(
    admin: AuthAccount,
    body: Record<string, unknown>,
    files: { originalname: string; buffer: Buffer; mimetype: string }[],
  ) {
    if (!this.emailMailer)
      throw new ServiceUnavailableException('SMTP não configurado.');
    let to: string;
    try {
      to = normalizeEmail(String(body.to ?? ''));
    } catch {
      throw new BadRequestException('Destinatário inválido.');
    }
    const cc = body.cc
      ? String(body.cc)
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
      : [];
    if (cc.some((item) => !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(item))) {
      throw new BadRequestException('Cc inválido.');
    }
    // sent_emails.cc_address aceita até 1000 caracteres: acima disso o e-mail sairia sem registro.
    if (cc.length > MAX_EMAIL_CC || cc.join(', ').length > 1000) {
      throw new BadRequestException(
        `Cc: no máximo ${MAX_EMAIL_CC} endereços, até 1000 caracteres.`,
      );
    }
    const subject = String(body.subject ?? '').trim();
    const html = String(body.html ?? '').trim();
    if (!subject || subject.length > 200 || !html || html.length > 500_000) {
      throw new BadRequestException('Informe título e conteúdo HTML válido.');
    }
    if (
      files.length > 5 ||
      files.some((file) => file.buffer.length > 5 * 1024 * 1024)
    ) {
      throw new BadRequestException(
        'Cada anexo deve ter até 5 MB e o limite é de 5 anexos.',
      );
    }
    // Tipo pela extensão e pelo conteúdo, nunca pelo que o cliente declarou.
    const attachments = files.map((file) => ({
      file,
      contentType: attachmentContentType(file.originalname, file.buffer),
    }));
    if (attachments.some((a) => a.contentType === null)) {
      throw new BadRequestException(
        `Anexo não permitido: use ${ATTACHMENT_EXTENSIONS_LABEL}, e o arquivo deve ser mesmo desse tipo.`,
      );
    }
    // Valida o motivo antes de enviar: depois do envio não há como desfazer.
    const reason = reasonOf(body);
    const email: AdminOutgoingEmail = {
      to,
      cc: cc.length ? cc.join(', ') : null,
      subject,
      html,
      attachments: attachments.map(({ file, contentType }) => ({
        filename: safeAttachmentName(file.originalname),
        content: file.buffer,
        contentType: contentType ?? undefined,
      })),
    };
    const sent = await this.emailMailer.send(email);
    // O e-mail já saiu: falha ao registrar não pode virar erro (o admin reenviaria em duplicidade),
    // mas o painel é avisado por `recorded: false`.
    let recorded = true;
    try {
      await this.repo().recordSentEmail(
        admin.id,
        { to, cc: email.cc, subject, html: sent.html, text: sent.text },
        sent.messageId,
        reason,
      );
    } catch (error) {
      recorded = false;
      this.logger.error(
        `e-mail enviado (${sent.messageId ?? 'sem id'}) mas não registrado: ${error instanceof Error ? error.message : 'erro'}`,
      );
    }
    return { ok: true as const, messageId: sent.messageId, recorded };
  }

  closedBeta(admin: AuthAccount) {
    return this.repo().closedBeta(admin.id);
  }

  /** Convida pelo e-mail com token no link (BR-BETA-002); o convite vale mesmo se o envio falhar.
   * Sem motivo: a auditoria já guarda quem convidou e quando. */
  async inviteClosedBeta(admin: AuthAccount, body: Record<string, unknown>) {
    let email: string;
    try {
      email = normalizeEmail(body.email);
    } catch {
      throw new BadRequestException('E-mail inválido.');
    }
    if (!this.tokens) {
      throw new ServiceUnavailableException('Tokens indisponíveis.');
    }
    // O banco guarda só o hash; o token em claro existe apenas no e-mail.
    const token = this.tokens.createOpaqueToken();
    const invite = await this.repo().inviteClosedBeta(
      admin.id,
      email,
      this.tokens.hashOpaqueToken(token),
    );
    if (!invite) {
      throw new ConflictException('Este e-mail já tem convite aberto.');
    }
    const emailSent = await this.sendClosedBetaInvite(email, token);
    return { ok: true as const, id: invite.id, emailSent };
  }

  /** Reenvia um convite aberto com token novo; o link anterior deixa de valer (BR-BETA-002). Sem motivo: é automático. */
  async resendClosedBetaInvite(admin: AuthAccount, id: string) {
    const inviteId = uuid(id, 'Convite');
    if (!this.tokens) {
      throw new ServiceUnavailableException('Tokens indisponíveis.');
    }
    const token = this.tokens.createOpaqueToken();
    const invite = await this.repo().resendClosedBetaInvite(
      admin.id,
      inviteId,
      this.tokens.hashOpaqueToken(token),
    );
    if (!invite) {
      throw new NotFoundException('Convite não encontrado ou já encerrado.');
    }
    const emailSent = await this.sendClosedBetaInvite(invite.email, token);
    return { ok: true as const, id: inviteId, emailSent };
  }

  private async sendClosedBetaInvite(
    email: string,
    token: string,
  ): Promise<boolean> {
    if (!this.closedBetaMailer) return false;
    return this.closedBetaMailer
      .sendClosedBetaInvite({ email, token })
      .then(() => true)
      .catch((error: unknown) => {
        // Sem o destinatário no log (PII): o relay costuma repetir o endereço no erro.
        this.logger.warn(
          `convite do closed beta não enviado: ${safeJobError(error).replace(/\S+@\S+/g, '<e-mail>')}`,
        );
        return false;
      });
  }

  async removeClosedBeta(
    admin: AuthAccount,
    id: string,
    body: Record<string, unknown>,
  ) {
    const reason = reasonOf(body);
    if (
      !(await this.repo().removeClosedBeta(
        admin.id,
        uuid(id, 'Convite'),
        reason,
      ))
    ) {
      throw new NotFoundException('Convite não encontrado ou já encerrado.');
    }
    return { ok: true as const };
  }

  /** Encerra o closed beta para todo o grupo (BR-BETA-005). */
  async endClosedBeta(admin: AuthAccount, body: Record<string, unknown>) {
    const ended = await this.repo().endClosedBeta(admin.id, reasonOf(body));
    return { ok: true as const, ended };
  }

  /** Liga/desliga o portão do closed beta (BR-BETA-006); motivo vai para a auditoria. */
  async setClosedBetaGate(admin: AuthAccount, body: Record<string, unknown>) {
    if (typeof body.enabled !== 'boolean') {
      throw new BadRequestException('Informe se o portão fica ligado.');
    }
    await this.repo().setClosedBetaGate(admin.id, body.enabled, reasonOf(body));
    return { ok: true as const, enabled: body.enabled };
  }

  actions(admin: AuthAccount) {
    return this.repo()
      .listActions(admin.id, 50)
      .then((items) => ({ items }));
  }

  /** Catálogo de áreas e quem tem acesso a quê (BR-ADMIN-007). */
  async panelAccess(admin: AuthAccount) {
    return {
      areas: PANEL_AREAS.map((id) => ({ id, label: PANEL_AREA_LABELS[id] })),
      people: await this.repo().panelAccess(admin.id),
    };
  }

  /** Define as áreas de uma conta pelo e-mail; lista vazia tira o acesso. */
  async setPanelAccess(admin: AuthAccount, body: Record<string, unknown>) {
    const reason = reasonOf(body);
    let email: string;
    try {
      email = normalizeEmail(body.email);
    } catch {
      throw new BadRequestException('E-mail inválido.');
    }
    let areas;
    try {
      areas = validatePanelAreas(body.areas);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    const target = await this.repo().findPanelAccessTarget(admin.id, email);
    if (!target) throw new NotFoundException('Nenhuma conta com esse e-mail.');
    const decision = canGrantPanelAccess({ actorId: admin.id, target });
    if (!decision.ok) {
      const messages = {
        SELF: 'Você não pode mudar o seu próprio acesso.',
        ADMIN:
          'Conta ADMIN já tem acesso total; isso muda só pelo admin:promote.',
        NOT_ACTIVE: 'Só contas ativas e com e-mail confirmado recebem acesso.',
      };
      throw new ForbiddenException({
        code: `ADMIN_ACCESS_${decision.reason}`,
        message: messages[decision.reason],
      });
    }
    await this.repo().setPanelAccess(admin.id, target.id, areas, reason);
    return { ok: true as const, areas };
  }

  private refuse(reason: string): never {
    const messages: Record<string, string> = {
      SELF: 'Você não pode suspender a própria conta.',
      PROTECTED_ROLE:
        'Contas de admin e do serviço não são suspensas pelo painel.',
      NOT_ACTIVE: 'Só contas ativas podem ser suspensas.',
      NOT_SUSPENDED: 'Só contas suspensas podem ser reativadas.',
    };
    throw new ForbiddenException({
      code: `ADMIN_${reason}`,
      message: messages[reason] ?? 'Ação não permitida.',
    });
  }

  private repo(): AdminRepository {
    if (!this.repository) {
      throw new ServiceUnavailableException('O painel exige o banco de dados.');
    }
    return this.repository;
  }
}
