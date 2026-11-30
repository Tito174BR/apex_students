import type {
  CardBillingDetails,
  CardEnvelope,
} from '../../core/subscription/billing.js';
import { fromProviderPlan } from '../../core/subscription/billing.js';
import {
  PaymentsProviderError,
  type CustomerInput,
  type CardEncryptionKey,
  type PaymentsGateway,
  type PaymentsIntegrationSettings,
  type PaymentsIntegrationStatus,
  type PaymentsOperations,
  type PixCharge,
  type ProviderPriceVersion,
  type ProviderWebhookEvent,
  type ProviderPayment,
  type ProviderPrice,
  type ProviderSubscription,
} from '../../core/ports/payments-gateway.js';
import { createHash, createHmac } from 'node:crypto';
import type { PaymentsConfig } from '../../platform/config/payments-config.js';

type Json = Record<string, unknown>;
type Fetch = typeof fetch;

/** Mesmo texto assinado que `aurora-payments-api/src/http/request-signature.ts` confere. */
export function signAuroraRequest(
  secret: string,
  timestamp: string,
  method: string,
  pathWithQuery: string,
  rawBody: string,
): string {
  const bodyHash = createHash('sha256').update(rawBody).digest('hex');
  const text = ['v1', timestamp, method.toUpperCase(), pathWithQuery, bodyHash];
  return createHmac('sha256', secret).update(text.join('\n')).digest('hex');
}

/** Adapter HTTP da Aurora Payments (rotas `/v1/*` com `x-api-key`). */
export class AuroraPaymentsGateway
  implements PaymentsGateway, PaymentsOperations
{
  constructor(
    private readonly config: PaymentsConfig,
    private readonly fetchImpl: Fetch = fetch,
  ) {}

  async listPrices(): Promise<ProviderPrice[]> {
    const body = await this.request('GET', '/v1/plans');
    const plans = Array.isArray(body.plans) ? (body.plans as Json[]) : [];
    return plans.flatMap((item) => {
      const plan = fromProviderPlan(item.code);
      const amountCents = item.amountCents;
      return plan && typeof amountCents === 'number' && amountCents > 0
        ? [{ plan, amountCents }]
        : [];
    });
  }

  async cardEncryptionKey(): Promise<CardEncryptionKey> {
    const body = await this.request('GET', '/v1/card-encryption-key');
    if (
      typeof body.kid !== 'string' ||
      typeof body.alg !== 'string' ||
      typeof body.spki !== 'string'
    ) {
      throw new PaymentsProviderError(
        'PAYMENTS_RESPONSE_INVALID',
        'Resposta inválida do serviço de pagamentos.',
        502,
      );
    }
    return { kid: body.kid, alg: body.alg, spki: body.spki };
  }

  async registerCustomer(input: CustomerInput): Promise<void> {
    await this.request('POST', '/v1/customers', {
      consumerReference: input.reference,
      name: input.name,
      email: input.email,
      cpfCnpj: input.cpfCnpj,
    });
  }

  async updateCustomer(
    reference: string,
    details: CardBillingDetails,
  ): Promise<void> {
    await this.request(
      'PUT',
      `/v1/customers/${encodeURIComponent(reference)}`,
      { ...details },
    );
  }

  async createSubscription(input: {
    reference: string;
    plan: 'pro' | 'apex';
    method: 'PIX' | 'CREDIT_CARD';
    idempotencyKey: string;
    encryptedCard?: CardEnvelope;
    remoteIp?: string;
  }): Promise<ProviderSubscription> {
    return toSubscription(
      await this.request(
        'POST',
        '/v1/subscriptions',
        {
          consumerReference: input.reference,
          plan: input.plan === 'pro' ? 'PRO' : 'APEX',
          method: input.method,
          ...(input.encryptedCard
            ? { encryptedCard: input.encryptedCard, remoteIp: input.remoteIp }
            : {}),
        },
        { 'idempotency-key': input.idempotencyKey },
      ),
    );
  }

  async getSubscription(id: string): Promise<ProviderSubscription> {
    return toSubscription(
      await this.request('GET', `/v1/subscriptions/${encodeURIComponent(id)}`),
    );
  }

  async reconcileSubscription(id: string): Promise<ProviderSubscription> {
    return toSubscription(
      await this.request(
        'POST',
        `/v1/subscriptions/${encodeURIComponent(id)}/reconcile`,
      ),
    );
  }

  async listPayments(subscriptionId: string): Promise<ProviderPayment[]> {
    const body = await this.request(
      'GET',
      `/v1/subscriptions/${encodeURIComponent(subscriptionId)}/payments`,
    );
    const payments = Array.isArray(body.payments)
      ? (body.payments as Json[])
      : [];
    return payments.map((p) => ({
      id: String(p.id),
      dueDate: toDate(p.dueDate) ?? '',
      amountCents: Number(p.amountCents),
      state: String(p.state),
      paidAt: toDate(p.paidAt),
      receiptUrl: asaasReceiptUrl(p.receiptUrl),
    }));
  }

  async getPix(subscriptionId: string, paymentId: string): Promise<PixCharge> {
    const body = await this.request(
      'GET',
      `/v1/subscriptions/${encodeURIComponent(subscriptionId)}/payments/${encodeURIComponent(paymentId)}/pix`,
    );
    return {
      qrCodeBase64: String(body.qrCodeBase64 ?? ''),
      copyPaste: String(body.copyPaste ?? ''),
      expirationDate: String(body.expirationDate ?? ''),
    };
  }

  async cancelSubscription(id: string): Promise<ProviderSubscription> {
    return toSubscription(
      await this.request(
        'POST',
        `/v1/subscriptions/${encodeURIComponent(id)}/cancel`,
      ),
    );
  }

  async listPriceVersions(): Promise<ProviderPriceVersion[]> {
    const body = await this.request('GET', '/v1/ops/prices');
    const prices = Array.isArray(body.prices) ? (body.prices as Json[]) : [];
    return prices.flatMap((p) =>
      (p.plan === 'PRO' || p.plan === 'APEX') &&
      typeof p.version === 'number' &&
      typeof p.amountCents === 'number'
        ? [
            {
              plan: p.plan,
              version: p.version,
              amountCents: p.amountCents,
              active: p.active === true,
              createdAt: String(p.createdAt ?? ''),
            },
          ]
        : [],
    );
  }

  async createPriceVersion(input: {
    plan: 'PRO' | 'APEX';
    version: number;
    amountCents: number;
  }): Promise<void> {
    await this.request('POST', '/v1/ops/prices', { ...input });
  }

  async integration(): Promise<PaymentsIntegrationStatus> {
    const body = await this.request('GET', '/v1/ops/integration-settings');
    const checkout = (body.checkout ?? {}) as Json;
    const webhook = (body.webhook ?? {}) as Json;
    const configured = body.configured === true;
    return {
      configured,
      settings: configured
        ? {
            checkoutSuccessUrl: String(checkout.successUrl ?? ''),
            checkoutCancelUrl: String(checkout.cancelUrl ?? ''),
            checkoutExpiredUrl: String(checkout.expiredUrl ?? ''),
            webhookUrl: String(webhook.url ?? ''),
            webhookEmail: String(webhook.email ?? ''),
          }
        : null,
      asaasWebhookId:
        typeof webhook.asaasWebhookId === 'string'
          ? webhook.asaasWebhookId
          : null,
      updatedAt: typeof body.updatedAt === 'string' ? body.updatedAt : null,
    };
  }

  async saveIntegration(settings: PaymentsIntegrationSettings): Promise<void> {
    await this.request('PUT', '/v1/ops/integration-settings', { ...settings });
  }

  async syncAsaasWebhook(): Promise<string> {
    const body = await this.request(
      'POST',
      '/v1/ops/integration-settings/asaas-webhook/sync',
    );
    return String(body.id ?? '');
  }

  async listWebhookEvents(
    state: string | null,
  ): Promise<ProviderWebhookEvent[]> {
    const query = state ? `?state=${encodeURIComponent(state)}` : '';
    const body = await this.request('GET', `/v1/ops/webhooks${query}`);
    const events = Array.isArray(body.events) ? (body.events as Json[]) : [];
    return events.map((e) => ({
      id: String(e.id),
      eventType: String(e.eventType ?? ''),
      state: String(e.state ?? ''),
      attempts: Number(e.attempts ?? 0),
      errorCode: typeof e.errorCode === 'string' ? e.errorCode : null,
      receivedAt: String(e.receivedAt ?? ''),
      processedAt: typeof e.processedAt === 'string' ? e.processedAt : null,
    }));
  }

  async retryWebhookEvent(id: string): Promise<void> {
    await this.request(
      'POST',
      `/v1/ops/webhooks/${encodeURIComponent(id)}/retry`,
    );
  }

  private signature(
    method: string,
    url: string,
    raw: string,
  ): Record<string, string> {
    const secret = this.config.signingSecret;
    if (!secret) return {};
    const { pathname, search } = new URL(url);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const hex = signAuroraRequest(
      secret,
      timestamp,
      method,
      pathname + search,
      raw,
    );
    return { 'x-signature-timestamp': timestamp, 'x-signature': `v1=${hex}` };
  }

  private async request(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    body?: Json,
    headers: Record<string, string> = {},
  ): Promise<Json> {
    const url = `${this.config.baseUrl}${path}`;
    const raw = body ? JSON.stringify(body) : '';
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method,
        headers: {
          accept: 'application/json',
          'x-api-key': this.config.internalApiKey,
          ...(body ? { 'content-type': 'application/json' } : {}),
          ...this.signature(method, url, raw),
          ...headers,
        },
        ...(body ? { body: raw } : {}),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    } catch (error) {
      // AbortSignal.timeout rejeita com TimeoutError; o resto é falha de conexão (DNS, porta, rede).
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      throw new PaymentsProviderError(
        timedOut ? 'PAYMENTS_TIMEOUT' : 'PAYMENTS_UNREACHABLE',
        timedOut
          ? 'O serviço de pagamentos demorou demais para responder.'
          : 'O serviço de pagamentos não respondeu.',
        0,
      );
    }

    const text = await response.text();
    let parsed: unknown = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = {};
    }
    const json = (
      typeof parsed === 'object' && parsed !== null ? parsed : {}
    ) as Json;

    if (!response.ok) {
      const error = (json.error ?? {}) as Json;
      throw new PaymentsProviderError(
        typeof error.code === 'string' ? error.code : 'PAYMENTS_ERROR',
        typeof error.message === 'string'
          ? error.message
          : 'O serviço de pagamentos recusou a operação.',
        response.status,
      );
    }
    return json;
  }
}

function toSubscription(body: Json): ProviderSubscription {
  if (typeof body.id !== 'string' || typeof body.status !== 'string') {
    throw new PaymentsProviderError(
      'PAYMENTS_RESPONSE_INVALID',
      'Resposta inválida do serviço de pagamentos.',
      502,
    );
  }
  return {
    id: body.id,
    status: body.status,
    method: body.method === 'CREDIT_CARD' ? 'CREDIT_CARD' : 'PIX',
    checkoutUrl: typeof body.checkoutUrl === 'string' ? body.checkoutUrl : null,
    paidUntil: toDate(body.paidUntil),
  };
}

/** Datas chegam como `YYYY-MM-DD` ou ISO; o app guarda só o dia. */
function toDate(value: unknown): string | null {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)
    ? value.slice(0, 10)
    : null;
}

/** O link vai para o navegador do aluno: só HTTPS do domínio da Asaas. */
function asaasReceiptUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    const host = url.hostname;
    return url.protocol === 'https:' &&
      (host === 'asaas.com' || host.endsWith('.asaas.com'))
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}
