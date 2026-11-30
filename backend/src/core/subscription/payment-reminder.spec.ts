import { describe, expect, it } from 'vitest';
import {
  PAYMENT_REMINDER_MAX,
  paymentReminderDue,
  type PaymentReminderState,
} from './payment-reminder.js';

const NOW = new Date('2026-11-10T12:00:00Z');
const state = (over: Partial<PaymentReminderState> = {}) => ({
  status: 'AWAITING_PAYMENT',
  createdAt: '2026-11-06T12:00:00Z',
  paidUntil: null,
  lastReminderAt: null,
  remindersSent: 0,
  ...over,
});

describe('paymentReminderDue (BR-SUBSCRIPTION-010)', () => {
  it('avisa 4 dias depois de a cobrança ficar pendente, não antes', () => {
    expect(paymentReminderDue(state(), NOW)).toBe(true);
    expect(
      paymentReminderDue(state({ createdAt: '2026-11-06T12:00:01Z' }), NOW),
    ).toBe(false);
  });

  it('repete a cada 4 dias a partir do último aviso', () => {
    const sent = { remindersSent: 1 };
    expect(
      paymentReminderDue(
        state({ ...sent, lastReminderAt: '2026-11-07T12:00:00Z' }),
        NOW,
      ),
    ).toBe(false);
    expect(
      paymentReminderDue(
        state({ ...sent, lastReminderAt: '2026-11-06T12:00:00Z' }),
        NOW,
      ),
    ).toBe(true);
  });

  it('renovação atrasada conta do fim do período pago, não da criação', () => {
    const pastDue = { status: 'PAST_DUE', createdAt: '2026-01-01T00:00:00Z' };
    expect(
      paymentReminderDue(state({ ...pastDue, paidUntil: '2026-11-08' }), NOW),
    ).toBe(false);
    expect(
      paymentReminderDue(state({ ...pastDue, paidUntil: '2026-11-06' }), NOW),
    ).toBe(true);
  });

  it('para no limite e nunca avisa assinatura paga, cancelada ou criando', () => {
    expect(
      paymentReminderDue(state({ remindersSent: PAYMENT_REMINDER_MAX }), NOW),
    ).toBe(false);
    for (const status of ['ACTIVE', 'CANCELED', 'CANCEL_PENDING', 'CREATING'])
      expect(paymentReminderDue(state({ status }), NOW)).toBe(false);
  });
});
