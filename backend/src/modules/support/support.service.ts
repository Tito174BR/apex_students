import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  cleanSearch,
  readPage,
  validateReason,
} from '../../core/admin/admin-policy.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import {
  SUPPORT_MAILER,
  SUPPORT_REPOSITORY,
  type SupportMailer,
  type SupportRepository,
} from '../../core/ports/support-repository.js';
import {
  TICKET_CATEGORIES,
  TICKET_STATUSES,
  ticketDueAt,
  validateReply,
  validateTicket,
  validateTicketStatus,
  type TicketCategory,
  type TicketStatus,
} from '../../core/support/support-ticket.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';

function uuid(value: string): string {
  if (!UUID_PATTERN.test(value))
    throw new BadRequestException('Ticket inválido.');
  return value;
}

function invalid<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    throw new BadRequestException((error as Error).message);
  }
}

@Injectable()
export class SupportService {
  private readonly logger = new Logger(SupportService.name);

  constructor(
    @Inject(SUPPORT_REPOSITORY)
    private readonly repository: SupportRepository | null,
    @Optional()
    @Inject(SUPPORT_MAILER)
    private readonly mailer: SupportMailer | null = null,
  ) {}

  /** Envio público. O campo `website` é uma armadilha para robôs: preenchido, finge sucesso e não grava. */
  async open(body: Record<string, unknown>) {
    const ticket = invalid(() => validateTicket(body));
    if (typeof body.website === 'string' && body.website.trim() !== '') {
      return { ok: true as const, protocol: 'RECEBIDO' };
    }
    const repository = this.repo();
    const now = new Date();
    const created = await repository.create(
      ticket,
      ticketDueAt(ticket.category, now),
    );
    return {
      ok: true as const,
      protocol: created.id.slice(0, 8).toUpperCase(),
    };
  }

  async list(
    admin: AuthAccount,
    query: {
      status?: unknown;
      category?: unknown;
      q?: unknown;
      page?: unknown;
      pageSize?: unknown;
    },
  ) {
    const page = readPage(query);
    const status = TICKET_STATUSES.includes(query.status as TicketStatus)
      ? (query.status as TicketStatus)
      : null;
    const category = TICKET_CATEGORIES.includes(
      query.category as TicketCategory,
    )
      ? (query.category as TicketCategory)
      : null;
    const result = await this.repo().list(admin.id, {
      status,
      category,
      search: cleanSearch(query.q),
      page,
    });
    return { ...result, page: page.page, pageSize: page.pageSize };
  }

  async detail(admin: AuthAccount, id: string) {
    const ticket = await this.repo().detail(admin.id, uuid(id));
    if (!ticket) throw new NotFoundException('Ticket não encontrado.');
    return ticket;
  }

  async counts(admin: AuthAccount) {
    return this.repo().counts(admin.id);
  }

  /** Responde: tenta enviar por e-mail (se o SMTP existir) e sempre guarda a resposta no ticket. */
  async reply(admin: AuthAccount, id: string, body: Record<string, unknown>) {
    const text = invalid(() => validateReply(body.body));
    const ticket = await this.detail(admin, id);
    if (ticket.status === 'RESOLVED') {
      throw new ConflictException(
        'O ticket está resolvido. Reabra antes de responder.',
      );
    }
    let emailed = false;
    if (this.mailer) {
      try {
        await this.mailer.sendReply({
          to: ticket.email,
          name: ticket.name,
          subject: ticket.subject,
          body: text,
          ticketId: ticket.id,
        });
        emailed = true;
      } catch (error) {
        this.logger.error(
          `falha ao enviar a resposta do ticket ${ticket.id}: ${(error as Error).message}`,
        );
      }
    }
    if (!(await this.repo().reply(admin.id, ticket.id, text, emailed))) {
      throw new NotFoundException('Ticket não encontrado.');
    }
    return { ok: true as const, emailed };
  }

  async setStatus(
    admin: AuthAccount,
    id: string,
    body: Record<string, unknown>,
  ) {
    const status = invalid(() => validateTicketStatus(body.status));
    const reason = invalid(() => validateReason(body.reason));
    if (!(await this.repo().setStatus(admin.id, uuid(id), status, reason))) {
      throw new NotFoundException('Ticket não encontrado.');
    }
    return { ok: true as const, status };
  }

  private repo(): SupportRepository {
    if (!this.repository) {
      throw new ServiceUnavailableException(
        'O suporte exige o banco de dados.',
      );
    }
    return this.repository;
  }
}
