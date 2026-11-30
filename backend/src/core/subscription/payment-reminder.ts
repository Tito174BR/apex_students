// Lembrete de cobrança pendente (BR-SUBSCRIPTION-010). O Apex avisa o
// estudante; a Asaas só processa o pagamento e a Aurora devolve o resultado.

/** Estados da Aurora em que há cobrança esperando pagamento. */
export const PAYMENT_REMINDER_STATUSES: readonly string[] = [
  'AWAITING_PAYMENT',
  'PAST_DUE',
];
/** Dentro da janela de 3 a 5 dias pedida pelo produto. */
export const PAYMENT_REMINDER_INTERVAL_DAYS = 4;
/** Depois disso a cobrança é tratada como abandonada: para de insistir. */
export const PAYMENT_REMINDER_MAX = 5;

const DAY_MS = 24 * 60 * 60 * 1_000;

export interface PaymentReminderState {
  status: string;
  createdAt: string;
  /** Último dia pago (`YYYY-MM-DD`), ou null sem pagamento confirmado. */
  paidUntil: string | null;
  lastReminderAt: string | null;
  remindersSent: number;
}

export function isPaymentPending(status: string): boolean {
  return PAYMENT_REMINDER_STATUSES.includes(status);
}

/** Primeiro aviso após um intervalo desde a pendência; depois, um a cada intervalo, até o limite. */
export function paymentReminderDue(
  state: PaymentReminderState,
  now: Date,
): boolean {
  if (!isPaymentPending(state.status)) return false;
  if (state.remindersSent >= PAYMENT_REMINDER_MAX) return false;
  // Renovação atrasada espera desde o fim do período pago (meia-noite em São Paulo).
  const pendingSince =
    state.status === 'PAST_DUE' && state.paidUntil
      ? `${state.paidUntil}T03:00:00Z`
      : state.createdAt;
  const since = Date.parse(state.lastReminderAt ?? pendingSince);
  if (!Number.isFinite(since)) return false;
  return now.getTime() - since >= PAYMENT_REMINDER_INTERVAL_DAYS * DAY_MS;
}
