import type {
  TicketCategory,
  TicketPriority,
  TicketStatus,
  ValidTicket,
} from '../support/support-ticket.js';
import type { SubscriptionPlan } from '../subscription/plan-catalog.js';

export interface SupportTicketRow {
  id: string;
  name: string;
  email: string;
  category: TicketCategory;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  /** Plano da conta com esse e-mail, se existir. */
  plan: SubscriptionPlan | null;
  dueAt: string | null;
  overdue: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SupportMessageRow {
  id: string;
  author: 'USER' | 'ADMIN';
  authorName: string | null;
  body: string;
  emailed: boolean;
  createdAt: string;
}

export interface SupportTicketDetail extends SupportTicketRow {
  /** Conta encontrada pelo e-mail do ticket (para abrir o usuário no painel). */
  account: { id: string; status: string } | null;
  messages: SupportMessageRow[];
}

export interface SupportRepository {
  /** Envio público e anônimo: grava com o papel de serviço. */
  create(
    ticket: ValidTicket,
    dueAt: Date | null,
  ): Promise<{ id: string; createdAt: string }>;
  list(
    adminId: string,
    filter: {
      status: TicketStatus | null;
      category: TicketCategory | null;
      search: string;
      page: { offset: number; pageSize: number };
    },
  ): Promise<{ items: SupportTicketRow[]; total: number }>;
  detail(adminId: string, id: string): Promise<SupportTicketDetail | null>;
  /** Grava a resposta, muda a situação para "aguardando" e audita, numa transação. */
  reply(
    adminId: string,
    id: string,
    body: string,
    emailed: boolean,
  ): Promise<boolean>;
  setStatus(
    adminId: string,
    id: string,
    status: TicketStatus,
    reason: string,
  ): Promise<boolean>;
  /** Quantos tickets não resolvidos há e quantos passaram do prazo. */
  counts(adminId: string): Promise<{ open: number; overdue: number }>;
}

export interface SupportMailer {
  sendReply(input: {
    to: string;
    name: string;
    subject: string;
    body: string;
    ticketId: string;
  }): Promise<void>;
}

export const SUPPORT_REPOSITORY = Symbol('SUPPORT_REPOSITORY');
export const SUPPORT_MAILER = Symbol('SUPPORT_MAILER');
