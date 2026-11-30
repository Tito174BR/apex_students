import type {
  CardBillingDetails,
  CardEnvelope,
  PaidPlan,
  PaymentMethod,
} from '../subscription/billing.js';

// Contrato com o serviço de pagamentos (Aurora Payments). O app nunca envia
// preço: o serviço resolve o valor da versão comercial ativa.

export interface ProviderPrice {
  plan: PaidPlan;
  amountCents: number;
}

export interface ProviderSubscription {
  id: string;
  status: string;
  method: PaymentMethod;
  /** Página hospedada da Asaas (cartão). */
  checkoutUrl: string | null;
  paidUntil: string | null;
}

export interface ProviderPayment {
  id: string;
  dueDate: string;
  amountCents: number;
  /** PENDING, PAID, OVERDUE, CANCELED, REFUNDED... */
  state: string;
  /** Data (YYYY-MM-DD) em que a Asaas registrou o pagamento. */
  paidAt?: string | null;
  /** Comprovante oficial da Asaas (HTTPS, domínio asaas.com). */
  receiptUrl?: string | null;
}

export interface PixCharge {
  qrCodeBase64: string;
  copyPaste: string;
  expirationDate: string;
}

export interface CustomerInput {
  /** Id estável da conta no app (consumerReference). */
  reference: string;
  name: string;
  email: string;
  cpfCnpj: string;
}

/** Chave pública (SPKI base64) com que o navegador cifra o cartão. */
export interface CardEncryptionKey {
  kid: string;
  alg: string;
  spki: string;
}

export interface PaymentsGateway {
  listPrices(): Promise<ProviderPrice[]>;
  cardEncryptionKey(): Promise<CardEncryptionKey>;
  registerCustomer(input: CustomerInput): Promise<void>;
  updateCustomer(reference: string, details: CardBillingDetails): Promise<void>;
  createSubscription(input: {
    reference: string;
    plan: PaidPlan;
    method: PaymentMethod;
    idempotencyKey: string;
    /** Só no cartão: envelope opaco e IP do comprador (exigido pela Asaas). */
    encryptedCard?: CardEnvelope;
    remoteIp?: string;
  }): Promise<ProviderSubscription>;
  getSubscription(id: string): Promise<ProviderSubscription>;
  /** Consulta a Asaas e atualiza o estado no serviço (sem webhook confiável). */
  reconcileSubscription(id: string): Promise<ProviderSubscription>;
  listPayments(subscriptionId: string): Promise<ProviderPayment[]>;
  getPix(subscriptionId: string, paymentId: string): Promise<PixCharge>;
  cancelSubscription(id: string): Promise<ProviderSubscription>;
}

/** Versão de preço cadastrada na Aurora (a ativa é a que o aluno paga). */
export interface ProviderPriceVersion {
  plan: 'PRO' | 'APEX';
  version: number;
  amountCents: number;
  active: boolean;
  createdAt: string;
}

/** URLs de retorno do checkout e webhook da Asaas, guardadas na Aurora. Sem segredos. */
export interface PaymentsIntegrationSettings {
  checkoutSuccessUrl: string;
  checkoutCancelUrl: string;
  checkoutExpiredUrl: string;
  webhookUrl: string;
  webhookEmail: string;
}

export interface PaymentsIntegrationStatus {
  configured: boolean;
  settings: PaymentsIntegrationSettings | null;
  asaasWebhookId: string | null;
  updatedAt: string | null;
}

export interface ProviderWebhookEvent {
  id: string;
  eventType: string;
  state: string;
  attempts: number;
  errorCode: string | null;
  receivedAt: string;
  processedAt: string | null;
}

/** Operação da Aurora feita pelo painel admin (rotas `/v1/ops/*`). */
export interface PaymentsOperations {
  listPriceVersions(): Promise<ProviderPriceVersion[]>;
  createPriceVersion(input: {
    plan: 'PRO' | 'APEX';
    version: number;
    amountCents: number;
  }): Promise<void>;
  integration(): Promise<PaymentsIntegrationStatus>;
  saveIntegration(settings: PaymentsIntegrationSettings): Promise<void>;
  /** Cria/atualiza o webhook na Asaas com a URL salva; devolve o id dele. */
  syncAsaasWebhook(): Promise<string>;
  listWebhookEvents(state: string | null): Promise<ProviderWebhookEvent[]>;
  retryWebhookEvent(id: string): Promise<void>;
}

/** Erro devolvido pelo serviço (`{ error: { code, message } }`) ou falha de rede. */
export class PaymentsProviderError extends Error {
  constructor(
    readonly code: string,
    message: string,
    /** Status HTTP do serviço; 0 = sem resposta (rede/timeout). */
    readonly status: number,
  ) {
    super(message);
    this.name = 'PaymentsProviderError';
  }
}

export const PAYMENTS_GATEWAY = Symbol('PAYMENTS_GATEWAY');
export const PAYMENTS_OPERATIONS = Symbol('PAYMENTS_OPERATIONS');
