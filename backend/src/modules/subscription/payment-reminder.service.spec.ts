import { describe, expect, it, vi } from 'vitest';
import type {
  BillingRepository,
  PaymentReminderCandidate,
} from '../../core/ports/billing-repository.js';
import type { BillingService, BillingStatus } from './billing.service.js';
import { PaymentReminderService } from './payment-reminder.service.js';

const NOW = new Date('2026-11-10T12:00:00Z');

function candidate(
  over: Partial<PaymentReminderCandidate> = {},
): PaymentReminderCandidate {
  return {
    subscriptionId: 'sub-1',
    account: { id: 'user-1', role: 'STUDENT', plan: 'free' },
    email: 'ana@example.test',
    name: 'Ana Souza',
    plan: 'pro',
    method: 'PIX',
    status: 'AWAITING_PAYMENT',
    createdAt: '2026-11-01T12:00:00Z',
    paidUntil: null,
    lastReminderAt: null,
    remindersSent: 0,
    ...over,
  };
}

function pending(over: Partial<BillingStatus> = {}): BillingStatus {
  return {
    plan: 'free',
    subscription: {
      id: 'sub-1',
      plan: 'pro',
      method: 'PIX',
      status: 'AWAITING_PAYMENT',
      paidUntil: null,
      checkoutUrl: null,
      hasAccess: false,
    },
    syncFailed: false,
    ...over,
  };
}

function setup(candidates: PaymentReminderCandidate[], status: BillingStatus) {
  const repository = {
    listPaymentReminderCandidates: vi.fn().mockResolvedValue(candidates),
    claimPaymentReminder: vi.fn().mockResolvedValue(true),
    releasePaymentReminder: vi.fn().mockResolvedValue(undefined),
  };
  const billing = { status: vi.fn().mockResolvedValue(status) };
  const mailer = { sendPaymentReminder: vi.fn().mockResolvedValue(undefined) };
  const service = new PaymentReminderService(
    repository as unknown as BillingRepository,
    billing as unknown as BillingService,
    mailer,
    () => NOW,
  );
  return { service, repository, billing, mailer };
}

describe('PaymentReminderService (BR-SUBSCRIPTION-010)', () => {
  it('confirma com a Aurora, reserva e envia o aviso da cobrança pendente', async () => {
    const { service, repository, billing, mailer } = setup(
      [candidate()],
      pending(),
    );
    await expect(service.run()).resolves.toBe(1);
    expect(billing.status).toHaveBeenCalledWith(candidate().account);
    expect(repository.claimPaymentReminder).toHaveBeenCalledWith('sub-1', null);
    expect(mailer.sendPaymentReminder).toHaveBeenCalledWith({
      email: 'ana@example.test',
      name: 'Ana Souza',
      planName: 'Pro',
      method: 'PIX',
    });
  });

  it('não avisa antes do prazo nem sem confirmação da Aurora', async () => {
    const early = setup(
      [candidate({ createdAt: '2026-11-08T12:00:00Z' })],
      pending(),
    );
    await expect(early.service.run()).resolves.toBe(0);
    expect(early.billing.status).not.toHaveBeenCalled();

    const paid = pending();
    paid.subscription!.status = 'ACTIVE';
    for (const status of [pending({ syncFailed: true }), paid]) {
      const ctx = setup([candidate()], status);
      await expect(ctx.service.run()).resolves.toBe(0);
      expect(ctx.repository.claimPaymentReminder).not.toHaveBeenCalled();
      expect(ctx.mailer.sendPaymentReminder).not.toHaveBeenCalled();
    }
  });

  it('outra rodada já reservou: não envia em dobro', async () => {
    const ctx = setup([candidate()], pending());
    ctx.repository.claimPaymentReminder.mockResolvedValue(false);
    await expect(ctx.service.run()).resolves.toBe(0);
    expect(ctx.mailer.sendPaymentReminder).not.toHaveBeenCalled();
  });

  it('e-mail falhou: desfaz a reserva e segue para o próximo', async () => {
    const ctx = setup(
      [candidate(), candidate({ subscriptionId: 'sub-2' })],
      pending(),
    );
    ctx.billing.status.mockImplementation(async () => pending());
    ctx.billing.status.mockResolvedValueOnce(pending()).mockResolvedValueOnce(
      pending({
        subscription: { ...pending().subscription!, id: 'sub-2' },
      }),
    );
    ctx.mailer.sendPaymentReminder
      .mockRejectedValueOnce(new Error('smtp down'))
      .mockResolvedValueOnce(undefined);
    await expect(ctx.service.run()).resolves.toBe(1);
    expect(ctx.repository.releasePaymentReminder).toHaveBeenCalledWith(
      'sub-1',
      null,
    );
  });
});
