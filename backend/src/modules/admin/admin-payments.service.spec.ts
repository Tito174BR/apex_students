import { describe, expect, it, vi } from 'vitest';
import type { AdminRepository } from '../../core/ports/admin-repository.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import {
  PaymentsProviderError,
  type PaymentsOperations,
} from '../../core/ports/payments-gateway.js';
import { AdminPaymentsService } from './admin-payments.service.js';

const ADMIN = { id: '00000000-0000-4000-8000-000000000001' } as AuthAccount;
const REASON = 'reajuste aprovado pela diretoria';
const SETTINGS = {
  checkoutSuccessUrl: 'https://app.test/planos',
  checkoutCancelUrl: 'https://app.test/planos',
  checkoutExpiredUrl: 'https://app.test/planos',
  webhookUrl: 'https://pay.test/v1/webhooks/asaas',
  webhookEmail: 'ops@example.test',
};

function setup() {
  const repository = { recordPaymentsAction: vi.fn(async () => undefined) };
  const payments = {
    listPriceVersions: vi.fn(async () => []),
    createPriceVersion: vi.fn(async () => undefined),
    integration: vi.fn(async () => ({
      configured: true,
      settings: SETTINGS,
      asaasWebhookId: 'wh-1',
      updatedAt: null,
    })),
    saveIntegration: vi.fn(async () => undefined),
    syncAsaasWebhook: vi.fn(async () => 'wh-1'),
    listWebhookEvents: vi.fn(async () => []),
    retryWebhookEvent: vi.fn(async () => undefined),
  };
  const service = new AdminPaymentsService(
    repository as unknown as AdminRepository,
    payments as PaymentsOperations,
  );
  return { service, repository, payments };
}

describe('AdminPaymentsService', () => {
  it('cria a versão de preço na Aurora e audita depois', async () => {
    const { service, repository, payments } = setup();
    await service.createPrice(ADMIN, {
      plan: 'PRO',
      version: 2,
      amountCents: 2990,
      reason: REASON,
    });
    expect(payments.createPriceVersion).toHaveBeenCalledWith({
      plan: 'PRO',
      version: 2,
      amountCents: 2990,
    });
    expect(repository.recordPaymentsAction).toHaveBeenCalledWith(
      ADMIN.id,
      'PAYMENTS_PRICE_CREATE',
      'PRO:v2',
      REASON,
    );
  });

  it('exige motivo e não chama a Aurora sem ele', async () => {
    const { service, payments } = setup();
    await expect(service.saveIntegration(ADMIN, SETTINGS)).rejects.toThrow();
    expect(payments.saveIntegration).not.toHaveBeenCalled();
  });

  it('recusa da Aurora vira 409 e não entra na auditoria', async () => {
    const { service, repository, payments } = setup();
    payments.createPriceVersion.mockRejectedValueOnce(
      new PaymentsProviderError(
        'PRICE_VERSION_CONFLICT',
        'A próxima versão de PRO deve ser 3.',
        409,
      ),
    );
    await expect(
      service.createPrice(ADMIN, {
        plan: 'PRO',
        version: 2,
        amountCents: 2990,
        reason: REASON,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(repository.recordPaymentsAction).not.toHaveBeenCalled();
  });

  it.each([
    ['PAYMENTS_UNREACHABLE', 0, 503, 'PAYMENTS_UNREACHABLE', /conectar/],
    ['PAYMENTS_TIMEOUT', 0, 503, 'PAYMENTS_TIMEOUT', /demorou/],
    ['UNAUTHORIZED', 401, 503, 'PAYMENTS_AUTH', /PAYMENTS_INTERNAL_API_KEY/],
    ['ASAAS_REJECTED', 502, 503, 'ASAAS_REJECTED', /^Asaas recusou/],
    ['INTERNAL', 500, 503, 'INTERNAL', /erro interno \(INTERNAL\)/],
  ])(
    'falha %s (%i) vira %i com código e mensagem própria',
    async (code, status, httpStatus, outCode, message) => {
      const { service, payments } = setup();
      payments.listPriceVersions.mockRejectedValueOnce(
        new PaymentsProviderError(code, 'Asaas recusou o webhook.', status),
      );
      const error = (await service.prices().catch((e: unknown) => e)) as {
        getStatus(): number;
        getResponse(): { code: string; message: string };
      };
      expect(error.getStatus()).toBe(httpStatus);
      expect(error.getResponse().code).toBe(outCode);
      expect(error.getResponse().message).toMatch(message);
    },
  );

  it('salva a integração só com os cinco campos e audita', async () => {
    const { service, repository, payments } = setup();
    await service.saveIntegration(ADMIN, {
      ...SETTINGS,
      extra: 'x',
      reason: REASON,
    });
    expect(payments.saveIntegration).toHaveBeenCalledWith(SETTINGS);
    expect(repository.recordPaymentsAction).toHaveBeenCalledWith(
      ADMIN.id,
      'PAYMENTS_SETTINGS_SAVE',
      'integration',
      REASON,
    );
  });

  it('recusa estado de webhook desconhecido', async () => {
    const { service, payments } = setup();
    await expect(service.webhooks('QUALQUER')).rejects.toMatchObject({
      status: 400,
    });
    expect(payments.listWebhookEvents).not.toHaveBeenCalled();
  });
});
