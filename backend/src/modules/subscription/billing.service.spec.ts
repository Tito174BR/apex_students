import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type {
  BillingRepository,
  StoredSubscription,
} from '../../core/ports/billing-repository.js';
import {
  PaymentsProviderError,
  type PaymentsGateway,
  type ProviderSubscription,
} from '../../core/ports/payments-gateway.js';
import type { SubscriptionPlan } from '../../core/subscription/plan-catalog.js';
import { BillingService } from './billing.service.js';

const NOW = new Date('2026-10-19T15:00:00Z');
const PROVIDER_ID = '9b1d4c2e-0000-4000-8000-000000000001';

const account = {
  id: '00000000-0000-4000-8000-000000000001',
  role: 'STUDENT' as const,
  name: 'Ana',
  email: 'ana@example.com',
  plan: 'free' as SubscriptionPlan,
};

const pixBody = { plan: 'pro', method: 'PIX', cpfCnpj: '123.456.789-09' };
const cardBody = {
  plan: 'apex',
  method: 'CREDIT_CARD',
  cpfCnpj: '12345678909',
  holderName: 'ALUNO TESTE',
  mobilePhone: '11987654321',
  postalCode: '01310100',
  address: 'Av. Paulista',
  addressNumber: '1000',
  province: 'Bela Vista',
  encryptedCard: {
    kid: 'a1b2c3d4e5f60718',
    key: 'QUJD',
    iv: 'AAAAAAAAAAAAAAAA',
    data: 'REVGR0g=',
  },
};

function stored(extra: Partial<StoredSubscription> = {}): StoredSubscription {
  return {
    id: 'local-1',
    plan: 'pro',
    method: 'PIX',
    idempotencyKey: 'key-000000000001',
    providerSubscriptionId: PROVIDER_ID,
    status: 'AWAITING_PAYMENT',
    paidUntil: null,
    checkoutUrl: null,
    providerCheckedAt: null,
    createdAt: '2026-10-19T12:00:00.000Z',
    ...extra,
  };
}

function remote(
  extra: Partial<ProviderSubscription> = {},
): ProviderSubscription {
  return {
    id: PROVIDER_ID,
    status: 'AWAITING_PAYMENT',
    method: 'PIX',
    checkoutUrl: null,
    paidUntil: null,
    ...extra,
  };
}

function setup(subscriptions: StoredSubscription[] = []) {
  const rows = [...subscriptions];
  const repository = {
    listSubscriptions: vi.fn(async () => [...rows]),
    createSubscription: vi.fn<BillingRepository['createSubscription']>(
      async (_account, input) => {
        const row = stored({
          id: `local-${rows.length + 1}`,
          ...input,
          providerSubscriptionId: null,
          status: 'CREATING',
        });
        rows.unshift(row);
        return row;
      },
    ),
    saveSync: vi.fn<BillingRepository['saveSync']>(async () => undefined),
    markFailed: vi.fn<BillingRepository['markFailed']>(async () => undefined),
    findGatewayEventTarget: vi.fn<BillingRepository['findGatewayEventTarget']>(
      async () => null,
    ),
    gatewayEventProcessed: vi.fn<BillingRepository['gatewayEventProcessed']>(
      async () => false,
    ),
    recordGatewayEvent: vi.fn<BillingRepository['recordGatewayEvent']>(
      async () => true,
    ),
    rememberDeletedSubscriptions: vi.fn<
      BillingRepository['rememberDeletedSubscriptions']
    >(async () => undefined),
    isDeletedSubscription: vi.fn<BillingRepository['isDeletedSubscription']>(
      async () => false,
    ),
    listPaymentReminderCandidates: vi.fn<
      BillingRepository['listPaymentReminderCandidates']
    >(async () => []),
    claimPaymentReminder: vi.fn<BillingRepository['claimPaymentReminder']>(
      async () => false,
    ),
    releasePaymentReminder: vi.fn<BillingRepository['releasePaymentReminder']>(
      async () => undefined,
    ),
  };
  const gateway = {
    listPrices: vi.fn(async () => [
      { plan: 'pro' as const, amountCents: 2990 },
      { plan: 'apex' as const, amountCents: 4990 },
    ]),
    registerCustomer: vi.fn(async () => undefined),
    updateCustomer: vi.fn(async () => undefined),
    cardEncryptionKey: vi.fn(async () => ({
      kid: 'a1b2c3d4e5f60718',
      alg: 'RSA-OAEP-256+A256GCM',
      spki: 'MIIB',
    })),
    createSubscription: vi.fn<PaymentsGateway['createSubscription']>(async () =>
      remote(),
    ),
    getSubscription: vi.fn(async () => remote()),
    reconcileSubscription: vi.fn(async () => remote()),
    listPayments: vi.fn<PaymentsGateway['listPayments']>(async () => [
      {
        id: 'pay-1',
        dueDate: '2026-10-19',
        amountCents: 2990,
        state: 'PENDING',
      },
    ]),
    getPix: vi.fn(async () => ({
      qrCodeBase64: 'iVBOR',
      copyPaste: '000201...',
      expirationDate: '2026-10-20',
    })),
    cancelSubscription: vi.fn(async () => remote({ status: 'CANCELED' })),
  } satisfies PaymentsGateway;
  const service = new BillingService(repository, gateway, () => NOW);
  return { service, repository, gateway };
}

describe('BillingService', () => {
  it('publica o preço vigente do serviço e deixa sem preço o que não foi cadastrado', async () => {
    const { service, gateway } = setup();
    gateway.listPrices.mockResolvedValue([{ plan: 'pro', amountCents: 2990 }]);
    const plans = await service.publicPlans();
    expect(plans.map((p) => [p.id, p.priceCents])).toEqual([
      ['free', 0],
      ['pro', 2990],
      ['apex', null],
    ]);
  });

  it('sem serviço de pagamentos os planos pagos ficam sem preço e assinar responde 503', async () => {
    const service = new BillingService(setup().repository, null, () => NOW);
    expect(
      (await service.publicPlans()).find((p) => p.id === 'pro')?.priceCents,
    ).toBeNull();
    await expect(service.subscribe(account, pixBody)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  describe('assinar', () => {
    it('PIX: cadastra o pagador, cria com chave de idempotência e devolve o QR sem liberar o plano', async () => {
      const { service, repository, gateway } = setup();
      const result = await service.subscribe(account, pixBody);

      expect(gateway.registerCustomer).toHaveBeenCalledWith({
        reference: account.id,
        name: 'Ana',
        email: 'ana@example.com',
        cpfCnpj: '12345678909',
      });
      const key =
        repository.createSubscription.mock.calls[0]![1].idempotencyKey;
      expect(gateway.createSubscription).toHaveBeenCalledWith({
        reference: account.id,
        plan: 'pro',
        method: 'PIX',
        idempotencyKey: key,
      });
      expect(result.pix).toMatchObject({ copyPaste: '000201...' });
      expect(result.plan).toBe('free');
      expect(result.subscription).toMatchObject({
        status: 'AWAITING_PAYMENT',
        hasAccess: false,
      });
    });

    it('cartão: completa o faturamento e repassa o cartão cifrado com o IP, sem checkout', async () => {
      const { service, gateway } = setup();
      gateway.createSubscription.mockResolvedValue(
        remote({ method: 'CREDIT_CARD' }),
      );
      gateway.reconcileSubscription.mockResolvedValue(
        remote({
          method: 'CREDIT_CARD',
          status: 'ACTIVE',
          paidUntil: '2026-11-19',
        }),
      );
      const result = await service.subscribe(account, cardBody, '203.0.113.7');
      expect(gateway.registerCustomer).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'ALUNO TESTE' }),
      );
      expect(gateway.updateCustomer).toHaveBeenCalledWith(
        account.id,
        expect.objectContaining({
          name: 'ALUNO TESTE',
          postalCode: '01310100',
        }),
      );
      expect(gateway.createSubscription).toHaveBeenCalledWith(
        expect.objectContaining({
          encryptedCard: cardBody.encryptedCard,
          remoteIp: '203.0.113.7',
        }),
      );
      expect(result.subscription?.hasAccess).toBe(true);
      expect(result.pix).toBeNull();
    });

    it('cartão recusado vira mensagem clara e libera nova tentativa', async () => {
      const { service, repository, gateway } = setup();
      gateway.createSubscription.mockRejectedValueOnce(
        new PaymentsProviderError(
          'ASAAS_REJECTED',
          'Solicitação rejeitada pelo provedor.',
          422,
        ),
      );
      await expect(
        service.subscribe(account, cardBody, '203.0.113.7'),
      ).rejects.toThrow('O pagamento foi recusado');
      expect(repository.markFailed).toHaveBeenCalled();
    });

    it('cartão sem IP identificado não chega ao serviço', async () => {
      const { service, gateway } = setup();
      await expect(service.subscribe(account, cardBody)).rejects.toThrow(
        BadRequestException,
      );
      expect(gateway.registerCustomer).not.toHaveBeenCalled();
    });

    it('plano sem preço publicado é 409 e não cadastra o pagador', async () => {
      const { service, gateway } = setup();
      gateway.listPrices.mockResolvedValue([
        { plan: 'pro', amountCents: 2990 },
      ]);
      await expect(
        service.subscribe(account, { ...pixBody, plan: 'apex' }),
      ).rejects.toThrow(
        'Este plano ainda não está disponível para assinatura.',
      );
      expect(gateway.registerCustomer).not.toHaveBeenCalled();
    });

    it('pedido inválido é 400 e não chega ao serviço', async () => {
      const { service, gateway } = setup();
      await expect(
        service.subscribe(account, {
          plan: 'pro',
          method: 'CREDIT_CARD',
          cpfCnpj: '12345678909',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(gateway.registerCustomer).not.toHaveBeenCalled();
    });

    it('com assinatura ativa, novo pedido é 409', async () => {
      const { service, gateway } = setup([
        stored({ status: 'ACTIVE', paidUntil: '2026-11-19' }),
      ]);
      await expect(service.subscribe(account, pixBody)).rejects.toThrow(
        ConflictException,
      );
      expect(gateway.createSubscription).not.toHaveBeenCalled();
    });

    it('recusa do serviço (4xx) libera nova tentativa; falha de rede guarda a chave para repetir', async () => {
      const { service, repository, gateway } = setup();
      gateway.createSubscription.mockRejectedValueOnce(
        new PaymentsProviderError(
          'PRICE_NOT_CONFIGURED',
          'Preço comercial não cadastrado.',
          409,
        ),
      );
      await expect(service.subscribe(account, pixBody)).rejects.toThrow(
        'Este plano ainda não está disponível para assinatura.',
      );
      expect(repository.markFailed).toHaveBeenCalledTimes(1);

      const retry = setup();
      retry.gateway.createSubscription.mockRejectedValueOnce(
        new PaymentsProviderError('PAYMENTS_UNREACHABLE', 'sem resposta', 0),
      );
      await expect(retry.service.subscribe(account, pixBody)).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(retry.repository.markFailed).not.toHaveBeenCalled();
      const firstKey =
        retry.repository.createSubscription.mock.calls[0]![1].idempotencyKey;

      await retry.service.subscribe(account, pixBody);
      expect(retry.repository.createSubscription).toHaveBeenCalledTimes(1);
      expect(
        retry.gateway.createSubscription.mock.calls[1]![0].idempotencyKey,
      ).toBe(firstKey);
    });
  });

  describe('status', () => {
    it('pagamento confirmado pelo serviço libera o plano da conta', async () => {
      const { service, repository, gateway } = setup([stored()]);
      gateway.reconcileSubscription.mockResolvedValue(
        remote({ status: 'ACTIVE', paidUntil: '2026-11-19' }),
      );
      const result = await service.status(account);
      expect(result.plan).toBe('pro');
      expect(repository.saveSync).toHaveBeenCalledWith(
        account,
        [
          expect.objectContaining({
            status: 'ACTIVE',
            paidUntil: '2026-11-19',
          }),
        ],
        'pro',
      );
    });

    it('período pago vencido volta a conta ao Gratuito', async () => {
      const { service, repository, gateway } = setup([
        stored({ status: 'ACTIVE', paidUntil: '2026-11-19' }),
      ]);
      gateway.getSubscription.mockResolvedValue(
        remote({ status: 'PAST_DUE', paidUntil: '2026-10-19' }),
      );
      const result = await service.status({ ...account, plan: 'pro' });
      expect(result.plan).toBe('free');
      expect(repository.saveSync.mock.calls[0]![2]).toBe('free');
    });

    it('sem resposta do serviço o plano não muda', async () => {
      const { service, repository, gateway } = setup([stored()]);
      gateway.reconcileSubscription.mockRejectedValue(
        new PaymentsProviderError('PAYMENTS_UNREACHABLE', 'sem resposta', 0),
      );
      const result = await service.status({ ...account, plan: 'pro' });
      expect(result).toMatchObject({ plan: 'pro', syncFailed: true });
      expect(repository.saveSync).not.toHaveBeenCalled();
    });

    it('consultas seguidas da mesma conta falam com o serviço uma vez só a cada 10 s', async () => {
      vi.useFakeTimers();
      try {
        const { service, gateway } = setup([stored()]);
        await service.status(account);
        await service.status(account);
        expect(gateway.reconcileSubscription).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(10_001);
        await service.status(account);
        expect(gateway.reconcileSubscription).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it('dentro do intervalo, falha anterior do serviço continua sinalizada', async () => {
      const { service, gateway } = setup([stored()]);
      gateway.reconcileSubscription.mockRejectedValue(
        new PaymentsProviderError('PAYMENTS_UNREACHABLE', 'sem resposta', 0),
      );
      await service.status(account);
      const second = await service.status(account);
      expect(second.syncFailed).toBe(true);
      expect(gateway.reconcileSubscription).toHaveBeenCalledTimes(1);
    });

    it('conta sem assinatura não consulta o serviço', async () => {
      const { service, gateway } = setup();
      expect(await service.status(account)).toEqual({
        plan: 'free',
        subscription: null,
        syncFailed: false,
      });
      expect(gateway.getSubscription).not.toHaveBeenCalled();
    });

    it('não reconcilia novamente durante a janela de sessenta segundos', async () => {
      const { service, gateway } = setup([
        stored({
          providerCheckedAt: new Date(NOW.getTime() - 30_000).toISOString(),
        }),
      ]);

      await service.status(account);

      expect(gateway.getSubscription).not.toHaveBeenCalled();
      expect(gateway.reconcileSubscription).not.toHaveBeenCalled();
    });
  });

  it('cancelar mantém o acesso até o fim do período pago', async () => {
    const { service, gateway } = setup([
      stored({ status: 'ACTIVE', paidUntil: '2026-11-19' }),
    ]);
    gateway.cancelSubscription.mockResolvedValue(
      remote({ status: 'CANCELED', paidUntil: '2026-11-19' }),
    );
    const result = await service.cancel({ ...account, plan: 'pro' });
    expect(result.plan).toBe('pro');
    expect(result.subscription).toMatchObject({
      status: 'CANCELED',
      hasAccess: true,
    });
  });

  it('reconsulta forçada ignora o cache e aplica o estado do serviço', async () => {
    const { service, gateway } = setup([stored()]);
    await service.status(account);
    gateway.reconcileSubscription.mockResolvedValue(
      remote({ status: 'ACTIVE', paidUntil: '2026-11-19' }),
    );
    const result = await service.reconcile(account);
    expect(gateway.reconcileSubscription).toHaveBeenCalledTimes(2);
    expect(result.plan).toBe('pro');
  });

  it('reconsulta forçada sem assinatura aberta responde 404', async () => {
    const { service } = setup([stored({ status: 'CANCELED' })]);
    await expect(service.reconcile(account)).rejects.toThrow(
      'Nenhuma assinatura para reconsultar.',
    );
  });

  it('evento autenticado reconsulta o gateway e projeta o entitlement uma vez', async () => {
    const { service, repository, gateway } = setup([stored()]);
    repository.findGatewayEventTarget.mockResolvedValue({
      localSubscriptionId: 'local-1',
      account: { id: account.id, role: account.role, plan: 'free' },
    });
    gateway.getSubscription.mockResolvedValue(
      remote({ status: 'ACTIVE', paidUntil: '2026-11-19' }),
    );

    await expect(
      service.receiveGatewayEvent({
        id: '41b779b6-81f1-4d8b-b15c-7c654d9ae94f',
        type: 'ENTITLEMENT_CHANGED',
        subscriptionId: PROVIDER_ID,
      }),
    ).resolves.toEqual({ applied: true });
    expect(gateway.getSubscription).toHaveBeenCalledWith(PROVIDER_ID);
    expect(repository.saveSync).toHaveBeenCalledWith(
      expect.objectContaining({ id: account.id }),
      [expect.objectContaining({ status: 'ACTIVE' })],
      'pro',
    );
    expect(repository.recordGatewayEvent).toHaveBeenCalledWith(
      '41b779b6-81f1-4d8b-b15c-7c654d9ae94f',
      'local-1',
    );

    repository.gatewayEventProcessed.mockResolvedValue(true);
    await expect(
      service.receiveGatewayEvent({
        id: '41b779b6-81f1-4d8b-b15c-7c654d9ae94f',
        type: 'ENTITLEMENT_CHANGED',
        subscriptionId: PROVIDER_ID,
      }),
    ).resolves.toEqual({ applied: false });
    expect(gateway.getSubscription).toHaveBeenCalledTimes(1);
  });

  it('aceita identificador UUIDv7 do webhook da Aurora', async () => {
    const { service, repository } = setup([stored()]);
    repository.findGatewayEventTarget.mockResolvedValue({
      localSubscriptionId: 'local-1',
      account: { id: account.id, role: account.role, plan: 'free' },
    });

    await expect(
      service.receiveGatewayEvent({
        id: '019a3e86-6b40-7c3d-8a31-25b1df6a5e01',
        type: 'ENTITLEMENT_CHANGED',
        subscriptionId: PROVIDER_ID,
      }),
    ).resolves.toEqual({ applied: true });
  });

  describe('cancelar assinatura que ficou em CREATING (sem id remoto)', () => {
    const orphan = () =>
      stored({ providerSubscriptionId: null, status: 'CREATING' });

    it('recupera a assinatura remota pela mesma chave e cancela no serviço', async () => {
      const { service, gateway, repository } = setup([orphan()]);
      const result = await service.cancel(account);
      expect(gateway.createSubscription).toHaveBeenCalledWith({
        reference: account.id,
        plan: 'pro',
        method: 'PIX',
        idempotencyKey: 'key-000000000001',
      });
      expect(gateway.cancelSubscription).toHaveBeenCalledWith(PROVIDER_ID);
      expect(repository.markFailed).not.toHaveBeenCalled();
      expect(repository.saveSync.mock.calls[0]![1]).toEqual([
        expect.objectContaining({
          providerSubscriptionId: PROVIDER_ID,
          status: 'CANCELED',
        }),
      ]);
      expect(result.subscription).toBeNull();
    });

    it('serviço recusa a chave (4xx): nada existe lá, só marca falha local', async () => {
      const { service, gateway, repository } = setup([orphan()]);
      gateway.createSubscription.mockRejectedValue(
        new PaymentsProviderError('REMOTE_IP_INVALID', 'IP obrigatório.', 422),
      );
      await service.cancel(account);
      expect(gateway.cancelSubscription).not.toHaveBeenCalled();
      expect(repository.markFailed).toHaveBeenCalledWith(account, 'local-1');
    });

    it('sem resposta do serviço: 503 e a assinatura continua em CREATING', async () => {
      const { service, gateway, repository } = setup([orphan()]);
      gateway.createSubscription.mockRejectedValue(
        new PaymentsProviderError('PAYMENTS_UNREACHABLE', 'sem resposta', 0),
      );
      await expect(service.cancel(account)).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(repository.markFailed).not.toHaveBeenCalled();
    });

    it('na exclusão de conta, cancela e grava o id remoto antes de guardá-lo', async () => {
      const { service, gateway, repository } = setup([orphan()]);
      await service.cancelForDeletion(account);
      expect(gateway.cancelSubscription).toHaveBeenCalledWith(PROVIDER_ID);
      expect(repository.saveSync.mock.calls[0]![1]).toEqual([
        expect.objectContaining({ providerSubscriptionId: PROVIDER_ID }),
      ]);
      expect(repository.saveSync.mock.invocationCallOrder[0]!).toBeLessThan(
        repository.rememberDeletedSubscriptions.mock.invocationCallOrder[0]!,
      );
    });
  });

  describe('histórico de pagamentos', () => {
    it('junta as cobranças de todas as assinaturas, mais recente primeiro, com recibo', async () => {
      const { service, repository, gateway } = setup();
      repository.listSubscriptions.mockResolvedValue([
        {
          ...stored(),
          id: 'a',
          plan: 'pro',
          providerSubscriptionId: 'sub-old',
          status: 'CANCELED',
        },
        {
          ...stored(),
          id: 'b',
          plan: 'apex',
          providerSubscriptionId: 'sub-new',
        },
        {
          ...stored(),
          id: 'c',
          providerSubscriptionId: null,
          status: 'FAILED',
        },
      ]);
      gateway.listPayments.mockImplementation(async (id: string) =>
        id === 'sub-old'
          ? [
              {
                id: 'p1',
                dueDate: '2026-09-19',
                amountCents: 2990,
                state: 'PAID',
                paidAt: '2026-09-19',
                receiptUrl: 'https://sandbox.asaas.com/r/1',
              },
            ]
          : [
              {
                id: 'p2',
                dueDate: '2026-10-19',
                amountCents: 4990,
                state: 'PENDING',
              },
            ],
      );

      const items = await service.payments(account);

      expect(gateway.listPayments).toHaveBeenCalledTimes(2);
      expect(items.map((i) => [i.id, i.plan, i.paidAt, i.receiptUrl])).toEqual([
        ['p2', 'apex', null, null],
        ['p1', 'pro', '2026-09-19', 'https://sandbox.asaas.com/r/1'],
      ]);
    });
    it('uma assinatura sem resposta não esconde o histórico das outras', async () => {
      const { service, repository, gateway } = setup();
      repository.listSubscriptions.mockResolvedValue([
        { ...stored(), id: 'a', providerSubscriptionId: 'sub-old' },
        { ...stored(), id: 'b', providerSubscriptionId: 'sub-new' },
      ]);
      gateway.listPayments.mockImplementation(async (id: string) => {
        if (id === 'sub-old') {
          throw new PaymentsProviderError('PAYMENTS_UNREACHABLE', 'x', 0);
        }
        return [
          { id: 'p2', dueDate: '2026-10-19', amountCents: 2990, state: 'PAID' },
        ];
      });
      expect((await service.payments(account)).map((i) => i.id)).toEqual([
        'p2',
      ]);

      gateway.listPayments.mockRejectedValue(
        new PaymentsProviderError('PAYMENTS_UNREACHABLE', 'x', 0),
      );
      await expect(service.payments(account)).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });

  describe('exclusão de conta', () => {
    const open = () =>
      stored({
        id: 'local-1',
        providerSubscriptionId: PROVIDER_ID,
        status: 'AWAITING_PAYMENT',
      });

    it('cancela a assinatura aberta no serviço e guarda o id antes de excluir', async () => {
      const { service, gateway, repository } = setup([open()]);
      await service.cancelForDeletion(account);
      expect(gateway.cancelSubscription).toHaveBeenCalledWith(PROVIDER_ID);
      expect(repository.rememberDeletedSubscriptions).toHaveBeenCalledWith(
        account,
      );
    });

    it('sem assinatura aberta não chama o serviço, mas guarda os ids antigos', async () => {
      const { service, gateway, repository } = setup([
        stored({
          id: 'old',
          providerSubscriptionId: PROVIDER_ID,
          status: 'CANCELED',
        }),
      ]);
      await service.cancelForDeletion(account);
      expect(gateway.cancelSubscription).not.toHaveBeenCalled();
      expect(repository.rememberDeletedSubscriptions).toHaveBeenCalled();
    });

    it('se o cancelamento falhar, lança e não guarda nada (a exclusão é interrompida)', async () => {
      const { service, gateway, repository } = setup([open()]);
      gateway.cancelSubscription.mockRejectedValue(new Error('gateway fora'));
      await expect(service.cancelForDeletion(account)).rejects.toBeDefined();
      expect(repository.rememberDeletedSubscriptions).not.toHaveBeenCalled();
    });

    it('evento de assinatura de conta excluída é aceito e ignorado, sem reenvio', async () => {
      const { service, repository } = setup();
      repository.isDeletedSubscription.mockResolvedValue(true);
      await expect(
        service.receiveGatewayEvent({
          id: '41b779b6-81f1-4d8b-b15c-7c654d9ae94f',
          type: 'ENTITLEMENT_CHANGED',
          subscriptionId: PROVIDER_ID,
        }),
      ).resolves.toEqual({ applied: false });
    });

    it('evento de assinatura desconhecida continua dando 404', async () => {
      const { service } = setup();
      await expect(
        service.receiveGatewayEvent({
          id: '51b779b6-81f1-4d8b-b15c-7c654d9ae94f',
          type: 'ENTITLEMENT_CHANGED',
          subscriptionId: PROVIDER_ID,
        }),
      ).rejects.toMatchObject({ status: 404 });
    });
  });
});
