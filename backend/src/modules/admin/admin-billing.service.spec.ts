import { describe, expect, it, vi } from 'vitest';
import type { AdminRepository } from '../../core/ports/admin-repository.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { PaymentReminderMailer } from '../../core/ports/billing-repository.js';
import type {
  BillingService,
  BillingStatus,
} from '../subscription/billing.service.js';
import { AdminBillingService } from './admin-billing.service.js';

const ADMIN = { id: '00000000-0000-4000-8000-000000000001' } as AuthAccount;
const USER_ID = '00000000-0000-4000-8000-000000000002';
const REASON = { reason: 'aluno pediu pelo suporte' };

function status(state: string | null): BillingStatus {
  return {
    plan: 'pro',
    syncFailed: false,
    subscription: state
      ? {
          id: 'sub-1',
          plan: 'pro',
          method: 'PIX',
          status: state,
          paidUntil: null,
          checkoutUrl: null,
          hasAccess: false,
        }
      : null,
  };
}

function setup(state: string | null = 'AWAITING_PAYMENT') {
  const repository = {
    userDetail: vi.fn(async () => ({
      id: USER_ID,
      role: 'STUDENT',
      name: 'Aluna Teste',
      email: 'aluna@example.test',
      plan: 'free',
      paidPlan: 'free',
    })),
    recordUserAction: vi.fn(async () => undefined),
  };
  const billing = {
    status: vi.fn(async () => status(state)),
    payments: vi.fn(async () => []),
    reconcile: vi.fn(async () => status(state)),
    cancel: vi.fn(async () => status('CANCELED')),
  };
  const mailer = { sendPaymentReminder: vi.fn(async () => undefined) };
  const service = new AdminBillingService(
    repository as unknown as AdminRepository,
    billing as unknown as BillingService,
    mailer as PaymentReminderMailer,
  );
  return { service, repository, billing, mailer };
}

describe('AdminBillingService', () => {
  it('cancela como o aluno e registra o motivo na auditoria depois', async () => {
    const { service, repository, billing } = setup();
    await service.act(ADMIN, USER_ID, 'cancel', REASON);
    expect(billing.cancel).toHaveBeenCalledWith(
      expect.objectContaining({ id: USER_ID, role: 'STUDENT' }),
    );
    expect(repository.recordUserAction).toHaveBeenCalledWith(
      ADMIN.id,
      USER_ID,
      'BILLING_CANCEL',
      REASON.reason,
    );
  });

  it('não audita quando o serviço de pagamentos falha', async () => {
    const { service, repository, billing } = setup();
    billing.reconcile.mockRejectedValue(new Error('fora do ar'));
    await expect(
      service.act(ADMIN, USER_ID, 'reconcile', REASON),
    ).rejects.toThrow('fora do ar');
    expect(repository.recordUserAction).not.toHaveBeenCalled();
  });

  it('exige motivo e ação conhecida', async () => {
    const { service, billing } = setup();
    await expect(service.act(ADMIN, USER_ID, 'cancel', {})).rejects.toThrow();
    await expect(service.act(ADMIN, USER_ID, 'refund', REASON)).rejects.toThrow(
      'Ação de pagamento desconhecida.',
    );
    expect(billing.cancel).not.toHaveBeenCalled();
  });

  it('lembra por e-mail só quando há cobrança pendente', async () => {
    const pending = setup('AWAITING_PAYMENT');
    await pending.service.act(ADMIN, USER_ID, 'remind', REASON);
    expect(pending.mailer.sendPaymentReminder).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'aluna@example.test', method: 'PIX' }),
    );

    const active = setup('ACTIVE');
    await expect(
      active.service.act(ADMIN, USER_ID, 'remind', REASON),
    ).rejects.toThrow('Não há cobrança pendente para lembrar.');
    expect(active.repository.recordUserAction).not.toHaveBeenCalled();
  });

  it('mostra o status mesmo quando o histórico não responde', async () => {
    const { service, billing } = setup();
    billing.payments.mockRejectedValue(new Error('timeout'));
    const result = await service.detail(ADMIN, USER_ID);
    expect(result).toMatchObject({ paymentsFailed: true, payments: [] });
    expect(result.subscription?.status).toBe('AWAITING_PAYMENT');
  });
});
