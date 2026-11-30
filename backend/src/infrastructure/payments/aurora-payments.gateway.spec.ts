import { describe, expect, it, vi } from 'vitest';
import { PaymentsProviderError } from '../../core/ports/payments-gateway.js';
import {
  AuroraPaymentsGateway,
  signAuroraRequest,
} from './aurora-payments.gateway.js';

const config = {
  baseUrl: 'http://payments.test',
  internalApiKey: 'internal-key',
  timeoutMs: 5_000,
};

function gatewayReturning(status: number, body: unknown) {
  const fetchImpl = vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
  );
  return {
    fetchImpl,
    gateway: new AuroraPaymentsGateway(
      config,
      fetchImpl as unknown as typeof fetch,
    ),
  };
}

describe('AuroraPaymentsGateway', () => {
  it('assina igual à Aurora (vetor compartilhado com o teste dela)', () => {
    expect(
      signAuroraRequest(
        'segredo-de-teste-com-mais-de-32-caracteres',
        '1763294400',
        'post',
        '/v1/customers?x=1',
        '{"a":1}',
      ),
    ).toBe('89e6998f673ffae4d61fdd1fd54bfb3a3d816763424b1cb74e351b8b6e26b3b9');
  });

  it('com segredo, manda timestamp e assinatura do corpo exato enviado', async () => {
    const secret = 'segredo-de-teste-com-mais-de-32-caracteres';
    const fetchImpl = vi.fn(
      async () => new Response('{"plans":[]}', { status: 200 }),
    );
    const gateway = new AuroraPaymentsGateway(
      { ...config, signingSecret: secret },
      fetchImpl as unknown as typeof fetch,
    );
    await gateway.saveIntegration({
      checkoutSuccessUrl: 'https://app.test/planos',
      checkoutCancelUrl: 'https://app.test/planos',
      checkoutExpiredUrl: 'https://app.test/planos',
      webhookUrl: 'https://pay.test/v1/webhooks/asaas',
      webhookEmail: 'ops@example.test',
    });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    const headers = init.headers as Record<string, string>;
    const { pathname, search } = new URL(url);
    expect(headers['x-signature']).toBe(
      `v1=${signAuroraRequest(secret, headers['x-signature-timestamp'], 'PUT', pathname + search, (init.body as string) ?? '')}`,
    );
    expect(init.body).toContain('checkoutSuccessUrl');
    expect(pathname).toBe('/v1/ops/integration-settings');
  });

  it('sem segredo, não manda assinatura (Aurora sem PAYMENTS_SIGNING_SECRET)', async () => {
    const { gateway, fetchImpl } = gatewayReturning(200, { plans: [] });
    await gateway.listPrices();
    const [, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(init.headers as Record<string, string>).not.toHaveProperty(
      'x-signature',
    );
  });

  it('lê a integração da Aurora pela rota /v1/ops com x-api-key', async () => {
    const { gateway, fetchImpl } = gatewayReturning(200, {
      configured: true,
      checkout: {
        checkoutSuccessUrl: 'https://app.test/planos',
        checkoutCancelUrl: 'https://app.test/planos',
        checkoutExpiredUrl: 'https://app.test/planos',
      },
      webhook: {
        url: 'https://pay.test/v1/webhooks/asaas',
        email: 'ops@example.test',
        asaasWebhookId: 'wh-1',
      },
      updatedAt: '2026-11-14T10:00:00.000Z',
    });
    const status = await gateway.integration();
    expect(status.settings?.webhookUrl).toBe(
      'https://pay.test/v1/webhooks/asaas',
    );
    expect(status.asaasWebhookId).toBe('wh-1');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('http://payments.test/v1/ops/integration-settings');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe(
      'internal-key',
    );
  });

  it('lista cobranças com recibo e descarta link que não é HTTPS da Asaas', async () => {
    const { gateway } = gatewayReturning(200, {
      payments: [
        {
          id: 'p1',
          dueDate: '2026-10-19',
          amountCents: 2990,
          state: 'PAID',
          paidAt: '2026-10-19',
          receiptUrl: 'https://sandbox.asaas.com/comprovantes/1',
        },
        {
          id: 'p2',
          dueDate: '2026-11-19',
          amountCents: 2990,
          state: 'PAID',
          paidAt: null,
          receiptUrl: 'https://asaas.com.evil.test/x',
        },
      ],
    });
    const payments = await gateway.listPayments('sub-1');
    expect(payments.map((p) => [p.paidAt, p.receiptUrl])).toEqual([
      ['2026-10-19', 'https://sandbox.asaas.com/comprovantes/1'],
      [null, null],
    ]);
  });

  it('lê só os preços pagos configurados', async () => {
    const { gateway, fetchImpl } = gatewayReturning(200, {
      plans: [
        { code: 'FREE', amountCents: null },
        { code: 'PRO', amountCents: 2990, version: 1 },
      ],
    });
    expect(await gateway.listPrices()).toEqual([
      { plan: 'pro', amountCents: 2990 },
    ]);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('http://payments.test/v1/plans');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe(
      'internal-key',
    );
  });

  it('cria assinatura com Idempotency-Key e sem valor no corpo', async () => {
    const { gateway, fetchImpl } = gatewayReturning(200, {
      id: '9b1d4c2e-0000-4000-8000-000000000001',
      status: 'AWAITING_PAYMENT',
      method: 'PIX',
      checkoutUrl: null,
      paidUntil: null,
    });
    const sub = await gateway.createSubscription({
      reference: 'user-1',
      plan: 'apex',
      method: 'PIX',
      idempotencyKey: 'key-123456789012',
    });
    expect(sub).toMatchObject({ status: 'AWAITING_PAYMENT', paidUntil: null });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(init.body as string)).toEqual({
      consumerReference: 'user-1',
      plan: 'APEX',
      method: 'PIX',
    });
    expect((init.headers as Record<string, string>)['idempotency-key']).toBe(
      'key-123456789012',
    );
  });

  it('normaliza paidUntil ISO para o dia', async () => {
    const { gateway } = gatewayReturning(200, {
      id: 's1',
      status: 'ACTIVE',
      method: 'CREDIT_CARD',
      checkoutUrl: 'https://asaas.com/checkoutSession/show?id=x',
      paidUntil: '2026-11-19T03:00:00.000Z',
    });
    expect(await gateway.getSubscription('s1')).toMatchObject({
      paidUntil: '2026-11-19',
      method: 'CREDIT_CARD',
    });
  });

  it('converte o erro do serviço em PaymentsProviderError com código e mensagem', async () => {
    const { gateway } = gatewayReturning(409, {
      error: {
        code: 'PRICE_NOT_CONFIGURED',
        message: 'Preço comercial não cadastrado.',
      },
    });
    await expect(gateway.getSubscription('s1')).rejects.toMatchObject({
      code: 'PRICE_NOT_CONFIGURED',
      status: 409,
      message: 'Preço comercial não cadastrado.',
    });
  });

  it('falha de rede vira PAYMENTS_UNREACHABLE', async () => {
    const gateway = new AuroraPaymentsGateway(config, (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch);
    const error = await gateway.listPrices().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PaymentsProviderError);
    expect(error).toMatchObject({ code: 'PAYMENTS_UNREACHABLE', status: 0 });
  });

  it('estouro do tempo vira PAYMENTS_TIMEOUT, separado de falha de rede', async () => {
    const gateway = new AuroraPaymentsGateway(config, (async () => {
      throw new DOMException('timeout', 'TimeoutError');
    }) as unknown as typeof fetch);
    const error = await gateway.listPrices().catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'PAYMENTS_TIMEOUT', status: 0 });
  });
});
