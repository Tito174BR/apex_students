import type { SubscriptionPlan } from './plan-catalog.js';

// Regras da assinatura paga. A Aurora Payments é a autoridade de preço e de
// pagamento; aqui fica só o que o app decide com o que ela devolve: qual
// plano a conta ganha, quando uma assinatura ainda está aberta e o que o
// estudante precisa informar para assinar.

export type PaidPlan = Exclude<SubscriptionPlan, 'free'>;
export type PaymentMethod = 'PIX' | 'CREDIT_CARD';

export const PAID_PLANS: readonly PaidPlan[] = ['pro', 'apex'];
export const PAYMENT_METHODS: readonly PaymentMethod[] = ['PIX', 'CREDIT_CARD'];

/** Estados da Aurora Payments que encerram a assinatura (não há mais cobrança). */
const CLOSED_STATUSES = new Set(['CANCELED', 'FAILED']);

/** Ordem de upgrade: o maior plano pago com acesso válido vence. */
const PLAN_RANK: Readonly<Record<SubscriptionPlan, number>> = {
  free: 0,
  pro: 1,
  apex: 2,
};

export class BillingRuleError extends Error {
  constructor(
    readonly code:
      | 'PLAN_NOT_BILLABLE'
      | 'METHOD_INVALID'
      | 'DOCUMENT_INVALID'
      | 'CARD_DATA_REQUIRED'
      | 'SUBSCRIPTION_OPEN',
    message: string,
  ) {
    super(message);
    this.name = 'BillingRuleError';
  }
}

export function isPaidPlan(value: unknown): value is PaidPlan {
  return PAID_PLANS.includes(value as PaidPlan);
}

export function toProviderPlan(plan: PaidPlan): 'PRO' | 'APEX' {
  return plan === 'pro' ? 'PRO' : 'APEX';
}

export function fromProviderPlan(code: unknown): PaidPlan | null {
  if (code === 'PRO') return 'pro';
  if (code === 'APEX') return 'apex';
  return null;
}

/** Data civil em São Paulo — a mesma referência que a Aurora Payments usa no `paidUntil`. */
export function brazilDate(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export interface SubscriptionSnapshot {
  plan: PaidPlan;
  status: string;
  /** Fim exclusivo do período pago (`YYYY-MM-DD`, próximo vencimento), ou null sem pagamento confirmado. */
  paidUntil: string | null;
}

/** Acesso pago vale enquanto o período pago não terminou — inclusive depois de cancelar (cancelar não estorna). */
export function hasPaidAccess(
  subscription: SubscriptionSnapshot,
  today: string,
): boolean {
  return subscription.paidUntil !== null && subscription.paidUntil > today;
}

/**
 * Plano da conta derivado só de pagamento confirmado pela Aurora Payments.
 * Sem período pago vigente, a conta volta ao Gratuito.
 */
export function entitledPlan(
  subscriptions: readonly SubscriptionSnapshot[],
  today: string,
): SubscriptionPlan {
  return subscriptions
    .filter((s) => hasPaidAccess(s, today))
    .reduce<SubscriptionPlan>(
      (best, s) => (PLAN_RANK[s.plan] > PLAN_RANK[best] ? s.plan : best),
      'free',
    );
}

export function isOpenSubscription(status: string): boolean {
  return !CLOSED_STATUSES.has(status);
}

export interface CardBillingDetails {
  /** Pagador do cartão = nome impresso no cartão. */
  name: string;
  mobilePhone: string;
  postalCode: string;
  address: string;
  addressNumber: string;
  province: string;
}

/**
 * Cartão cifrado no navegador com a chave pública da Aurora Payments
 * (RSA-OAEP-256 + AES-256-GCM). O app só repassa: não consegue abrir, não grava, não loga.
 */
export interface CardEnvelope {
  kid: string;
  key: string;
  iv: string;
  data: string;
}

export interface CheckoutRequest {
  plan: PaidPlan;
  method: PaymentMethod;
  /** Só dígitos. Segue para a Aurora Payments e não é persistido aqui. */
  cpfCnpj: string;
  card: CardBillingDetails | null;
  encryptedCard: CardEnvelope | null;
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
function cardEnvelope(value: unknown): CardEnvelope | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const field = (name: string, max: number, pattern: RegExp) =>
    typeof v[name] === 'string' &&
    (v[name] as string).length <= max &&
    pattern.test(v[name] as string);
  if (
    !field('kid', 64, /^[a-f0-9]{8,64}$/) ||
    !field('key', 1024, BASE64) ||
    !field('iv', 24, BASE64) ||
    !field('data', 4096, BASE64)
  )
    return null;
  return {
    kid: v.kid as string,
    key: v.key as string,
    iv: v.iv as string,
    data: v.data as string,
  };
}

const digits = (value: unknown): string =>
  typeof value === 'string' ? value.replace(/\D/g, '') : '';
const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/** Valida o pedido de assinatura vindo do estudante. Preço e valor nunca entram. */
export function normalizeCheckoutRequest(input: unknown): CheckoutRequest {
  const body = (
    typeof input === 'object' && input !== null ? input : {}
  ) as Record<string, unknown>;
  if (!isPaidPlan(body.plan)) {
    throw new BillingRuleError(
      'PLAN_NOT_BILLABLE',
      'Escolha o plano Pro ou Apex para assinar.',
    );
  }
  if (!PAYMENT_METHODS.includes(body.method as PaymentMethod)) {
    throw new BillingRuleError(
      'METHOD_INVALID',
      'Escolha PIX ou cartão de crédito.',
    );
  }
  const method = body.method as PaymentMethod;
  const cpfCnpj = digits(body.cpfCnpj);
  if (!/^(\d{11}|\d{14})$/.test(cpfCnpj)) {
    throw new BillingRuleError(
      'DOCUMENT_INVALID',
      'Informe um CPF ou CNPJ válido.',
    );
  }
  if (method === 'PIX')
    return {
      plan: body.plan,
      method,
      cpfCnpj,
      card: null,
      encryptedCard: null,
    };

  const card: CardBillingDetails = {
    name: text(body.holderName, 100),
    mobilePhone: digits(body.mobilePhone),
    postalCode: digits(body.postalCode),
    address: text(body.address, 120),
    addressNumber: text(body.addressNumber, 20),
    province: text(body.province, 80),
  };
  if (
    !card.name ||
    !/^\d{10,11}$/.test(card.mobilePhone) ||
    !/^\d{8}$/.test(card.postalCode) ||
    !card.address ||
    !card.addressNumber ||
    !card.province
  ) {
    throw new BillingRuleError(
      'CARD_DATA_REQUIRED',
      'Para pagar com cartão, informe nome impresso, celular, CEP, endereço, número e bairro.',
    );
  }
  const encryptedCard = cardEnvelope(body.encryptedCard);
  if (!encryptedCard) {
    throw new BillingRuleError(
      'CARD_DATA_REQUIRED',
      'Informe número, nome, validade e CVV do cartão.',
    );
  }
  return { plan: body.plan, method, cpfCnpj, card, encryptedCard };
}

export interface OpenSubscription {
  plan: PaidPlan;
  method: PaymentMethod;
  status: string;
}

/**
 * Uma assinatura aberta por conta. O mesmo pedido PIX ainda aguardando pagamento é
 * retomado (sem nova cobrança); cartão cobra na hora, então cada "Pagar" é um pedido
 * novo e uma tentativa em aberto precisa ser cancelada antes. Trocar de plano ou de
 * meio também exige cancelar antes.
 */
export function resolveSubscriptionStart(
  open: OpenSubscription | null,
  request: Pick<CheckoutRequest, 'plan' | 'method'>,
): 'create' | 'resume' {
  if (!open) return 'create';
  if (
    open.plan === request.plan &&
    open.method === request.method &&
    open.method === 'PIX' &&
    open.status !== 'ACTIVE'
  ) {
    return 'resume';
  }
  throw new BillingRuleError(
    'SUBSCRIPTION_OPEN',
    open.status === 'ACTIVE'
      ? 'Você já tem uma assinatura ativa. Cancele-a antes de trocar de plano.'
      : 'Há uma assinatura aguardando pagamento. Conclua ou cancele antes de escolher outra opção.',
  );
}
