// Suporte (BR-SUPPORT-001 a 005): quem escreve pela página pública vira um ticket que a
// equipe atende no painel de admin. Regras puras: validação, prazo e prioridade.

export const TICKET_CATEGORIES = [
  'conta',
  'pagamento',
  'bug',
  'denuncia',
  'lgpd',
  'outro',
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_STATUSES = ['OPEN', 'WAITING_USER', 'RESOLVED'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_NAME_MAX = 80;
export const TICKET_EMAIL_MAX = 254;
export const TICKET_SUBJECT_MIN = 3;
export const TICKET_SUBJECT_MAX = 120;
export const TICKET_MESSAGE_MIN = 10;
export const TICKET_MESSAGE_MAX = 4_000;
export const REPLY_MAX = 4_000;
/** Pedidos sobre dados pessoais (LGPD) têm resposta em até 15 dias. */
export const LGPD_DEADLINE_DAYS = 15;

export interface ValidTicket {
  name: string;
  email: string;
  category: TicketCategory;
  subject: string;
  message: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const squash = (value: unknown): string =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';

export function validateTicket(input: Record<string, unknown>): ValidTicket {
  const name = squash(input.name);
  if (name.length < 2 || name.length > TICKET_NAME_MAX) {
    throw new Error('Informe seu nome.');
  }
  const email = squash(input.email).toLowerCase();
  if (email.length > TICKET_EMAIL_MAX || !EMAIL.test(email)) {
    throw new Error('Informe um e-mail válido para podermos responder.');
  }
  if (!TICKET_CATEGORIES.includes(input.category as TicketCategory)) {
    throw new Error('Escolha o assunto.');
  }
  const subject = squash(input.subject);
  if (subject.length < TICKET_SUBJECT_MIN) {
    throw new Error('Dê um título ao seu pedido.');
  }
  if (subject.length > TICKET_SUBJECT_MAX) {
    throw new Error(`O título pode ter até ${TICKET_SUBJECT_MAX} caracteres.`);
  }
  const message = cleanBody(input.message);
  if (message.length < TICKET_MESSAGE_MIN) {
    throw new Error(
      `Conte um pouco mais (pelo menos ${TICKET_MESSAGE_MIN} caracteres).`,
    );
  }
  if (message.length > TICKET_MESSAGE_MAX) {
    throw new Error(
      `A mensagem pode ter até ${TICKET_MESSAGE_MAX} caracteres.`,
    );
  }
  return {
    name,
    email,
    category: input.category as TicketCategory,
    subject,
    message,
  };
}

function cleanBody(value: unknown): string {
  return typeof value === 'string'
    ? value
        .trim()
        .replace(/\r\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
    : '';
}

export function validateReply(value: unknown): string {
  const body = cleanBody(value);
  if (body.length < 2) throw new Error('Escreva a resposta.');
  if (body.length > REPLY_MAX) {
    throw new Error(`A resposta pode ter até ${REPLY_MAX} caracteres.`);
  }
  return body;
}

export function validateTicketStatus(value: unknown): TicketStatus {
  if (!TICKET_STATUSES.includes(value as TicketStatus)) {
    throw new Error('Situação inválida.');
  }
  return value as TicketStatus;
}

/** Prazo de resposta: só pedidos de LGPD têm um (15 dias corridos). */
export function ticketDueAt(category: TicketCategory, createdAt: Date) {
  if (category !== 'lgpd') return null;
  return new Date(createdAt.getTime() + LGPD_DEADLINE_DAYS * 86_400_000);
}

export type TicketPriority = 'HIGH' | 'NORMAL';

/** Apex tem suporte prioritário e pedidos de LGPD sempre sobem na fila. */
export function ticketPriority(input: {
  category: TicketCategory;
  plan: string | null;
}): TicketPriority {
  return input.category === 'lgpd' || input.plan === 'apex' ? 'HIGH' : 'NORMAL';
}

/** Uma resposta da equipe espera a pessoa; uma resposta dela reabre. */
export function statusAfterMessage(author: 'USER' | 'ADMIN'): TicketStatus {
  return author === 'ADMIN' ? 'WAITING_USER' : 'OPEN';
}
