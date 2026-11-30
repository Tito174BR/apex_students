import type { AccountRole } from './auth-repository.js';
import type { SubscriptionPlan } from '../subscription/plan-catalog.js';
import type { PaidPlan, PaymentMethod } from '../subscription/billing.js';

export interface BillingAccount {
  id: string;
  role: AccountRole;
}

export interface BillingEventTarget {
  localSubscriptionId: string;
  account: BillingAccount & { plan: SubscriptionPlan };
}

/** Vínculo da conta com uma assinatura da Aurora Payments. */
export interface StoredSubscription {
  id: string;
  plan: PaidPlan;
  method: PaymentMethod;
  idempotencyKey: string;
  providerSubscriptionId: string | null;
  status: string;
  paidUntil: string | null;
  checkoutUrl: string | null;
  providerCheckedAt: string | null;
  createdAt: string;
}

export interface SubscriptionStateUpdate {
  id: string;
  providerSubscriptionId: string;
  status: string;
  paidUntil: string | null;
  checkoutUrl: string | null;
  /** Estado lido antes da consulta ao serviço; se mudou no banco, a escrita é descartada. */
  expected: { status: string; paidUntil: string | null };
}

/** Assinatura com cobrança pendente e o contato do dono (BR-SUBSCRIPTION-010). */
export interface PaymentReminderCandidate {
  subscriptionId: string;
  account: BillingAccount & { plan: SubscriptionPlan };
  email: string;
  name: string;
  plan: PaidPlan;
  method: PaymentMethod;
  status: string;
  createdAt: string;
  paidUntil: string | null;
  lastReminderAt: string | null;
  remindersSent: number;
}

export interface PaymentReminderMailer {
  sendPaymentReminder(input: {
    email: string;
    name: string;
    planName: string;
    method: PaymentMethod;
  }): Promise<void>;
}

export const PAYMENT_REMINDER_MAILER = Symbol('PAYMENT_REMINDER_MAILER');

export interface BillingRepository {
  /** Mais recentes primeiro. */
  listSubscriptions(account: BillingAccount): Promise<StoredSubscription[]>;
  /** Registra a intenção antes de chamar o serviço (a chave de idempotência sobrevive a falhas). */
  createSubscription(
    account: BillingAccount,
    input: { plan: PaidPlan; method: PaymentMethod; idempotencyKey: string },
  ): Promise<StoredSubscription>;
  /** Grava o estado vindo do serviço e o plano da conta, na mesma transação. */
  saveSync(
    account: BillingAccount,
    updates: readonly SubscriptionStateUpdate[],
    plan: SubscriptionPlan,
  ): Promise<void>;
  /** Pedido rejeitado antes de existir no serviço: libera a conta para tentar de novo. */
  markFailed(account: BillingAccount, id: string): Promise<void>;
  /** Resolve a conta pelo id da assinatura no gateway, sem confiar no payload do evento. */
  findGatewayEventTarget(
    providerSubscriptionId: string,
  ): Promise<BillingEventTarget | null>;
  gatewayEventProcessed(eventId: string): Promise<boolean>;
  /** Guarda os ids remotos das assinaturas da conta antes de excluí-la (BR-AUTH-005). */
  rememberDeletedSubscriptions(account: BillingAccount): Promise<void>;
  /** O evento é de uma assinatura de conta já excluída (deve ser ignorado, não reenviado). */
  isDeletedSubscription(providerSubscriptionId: string): Promise<boolean>;
  recordGatewayEvent(
    eventId: string,
    localSubscriptionId: string,
  ): Promise<boolean>;
  /** Pendentes abaixo do limite de avisos, das que esperam há mais tempo para as mais novas. */
  listPaymentReminderCandidates(
    limit: number,
  ): Promise<PaymentReminderCandidate[]>;
  /** Reserva o aviso se ninguém reservou desde a leitura; false quando outra rodada já reservou. */
  claimPaymentReminder(
    id: string,
    previousReminderAt: string | null,
  ): Promise<boolean>;
  /** Desfaz a reserva quando o e-mail não saiu, para tentar na próxima rodada. */
  releasePaymentReminder(
    id: string,
    previousReminderAt: string | null,
  ): Promise<void>;
}

export const BILLING_REPOSITORY = Symbol('BILLING_REPOSITORY');
