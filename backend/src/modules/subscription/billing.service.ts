import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type {
  BillingRepository,
  StoredSubscription,
  SubscriptionStateUpdate,
} from '../../core/ports/billing-repository.js';
import {
  PaymentsProviderError,
  type CardEncryptionKey,
  type PaymentsGateway,
  type PixCharge,
  type ProviderPrice,
  type ProviderSubscription,
} from '../../core/ports/payments-gateway.js';
import {
  BillingRuleError,
  brazilDate,
  entitledPlan,
  hasPaidAccess,
  isOpenSubscription,
  normalizeCheckoutRequest,
  resolveSubscriptionStart,
  type PaidPlan,
} from '../../core/subscription/billing.js';
import {
  publicPlanCatalog,
  type PlanDefinition,
  type SubscriptionPlan,
} from '../../core/subscription/plan-catalog.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';

type Account = Pick<AuthAccount, 'id' | 'role' | 'name' | 'email' | 'plan'>;
type StatusAccount = Pick<AuthAccount, 'id' | 'role' | 'plan'>;

export interface SubscriptionView {
  id: string;
  plan: PaidPlan;
  method: 'PIX' | 'CREDIT_CARD';
  status: string;
  paidUntil: string | null;
  checkoutUrl: string | null;
  hasAccess: boolean;
}

/** Uma cobrança no histórico; `receiptUrl` é o comprovante oficial da Asaas. */
export interface PaymentHistoryItem {
  id: string;
  plan: PaidPlan;
  method: 'PIX' | 'CREDIT_CARD';
  dueDate: string;
  amountCents: number;
  state: string;
  paidAt: string | null;
  receiptUrl: string | null;
}

export interface BillingStatus {
  plan: SubscriptionPlan;
  subscription: SubscriptionView | null;
  /** O serviço de pagamentos não respondeu: estado mostrado é o último salvo. */
  syncFailed: boolean;
}

/** Estados em que vale perguntar à Asaas (via serviço) se o pagamento caiu. */
const RECONCILE_STATUSES = new Set([
  'CREATING',
  'UNCERTAIN',
  'AWAITING_PAYMENT',
  'PAST_DUE',
  'CANCEL_PENDING',
]);
const PRICE_CACHE_MS = 60_000;
const SUBSCRIPTION_SYNC_CACHE_MS = 60_000;
const SYNC_MIN_INTERVAL_MS = 10_000;
const SYNC_MEMORY_LIMIT = 5_000;

/**
 * Orquestra a assinatura paga com a Aurora Payments. Regras em
 * core/subscription/billing.ts; aqui só a sequência de chamadas, o vínculo
 * persistido e a tradução de erros.
 */
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  private priceCache: { at: number; prices: ProviderPrice[] } | null = null;
  private readonly lastSync = new Map<
    string,
    { at: number; syncFailed: boolean }
  >();

  constructor(
    private readonly repository: BillingRepository | null,
    private readonly gateway: PaymentsGateway | null,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  /** Catálogo público com o preço vigente do serviço; sem preço, `priceCents: null`. */
  async publicPlans(): Promise<PlanDefinition[]> {
    const prices = await this.prices();
    return publicPlanCatalog().map((plan) =>
      plan.id === 'free'
        ? plan
        : {
            ...plan,
            priceCents:
              prices.find((price) => price.plan === plan.id)?.amountCents ??
              null,
          },
    );
  }

  async status(account: StatusAccount): Promise<BillingStatus> {
    const subscriptions = await this.repo.listSubscriptions(account);
    if (!subscriptions.length) {
      return { plan: account.plan, subscription: null, syncFailed: false };
    }
    const today = brazilDate(this.clock());
    let syncFailed = false;
    const updates: SubscriptionStateUpdate[] = [];
    const recent = this.lastSync.get(account.id);
    if (recent && Date.now() - recent.at < SYNC_MIN_INTERVAL_MS) {
      syncFailed = recent.syncFailed;
    } else if (this.gateway) {
      for (const stored of subscriptions) {
        if (!this.needsRefresh(stored, today, this.clock())) continue;
        try {
          const remote = RECONCILE_STATUSES.has(stored.status)
            ? await this.gateway.reconcileSubscription(
                stored.providerSubscriptionId!,
              )
            : await this.gateway.getSubscription(
                stored.providerSubscriptionId!,
              );
          updates.push(toUpdate(stored, remote));
        } catch (error) {
          syncFailed = true;
          this.logger.warn(`billing sync failed: ${describe(error)}`);
        }
      }
      if (this.lastSync.size >= SYNC_MEMORY_LIMIT) this.lastSync.clear();
      this.lastSync.set(account.id, { at: Date.now(), syncFailed });
    } else {
      syncFailed = subscriptions.some((s) =>
        this.needsRefresh(s, today, this.clock()),
      );
    }
    return this.persist(account, subscriptions, updates, today, syncFailed);
  }

  /** Chave pública da Aurora Payments para o navegador cifrar o cartão. */
  cardEncryptionKey(): Promise<CardEncryptionKey> {
    const gateway = this.requireGateway();
    return this.provider(() => gateway.cardEncryptionKey());
  }

  async subscribe(
    account: Account,
    body: unknown,
    /** IP do comprador; a Asaas exige no cartão para antifraude. */
    remoteIp?: string,
  ): Promise<BillingStatus & { pix: PixCharge | null }> {
    const request = this.rule(() => normalizeCheckoutRequest(body));
    const gateway = this.requireGateway();
    if (request.encryptedCard && !remoteIp) {
      throw new BadRequestException(
        'Não foi possível identificar sua conexão.',
      );
    }
    const subscriptions = await this.repo.listSubscriptions(account);
    const open =
      subscriptions.find((s) => isOpenSubscription(s.status)) ?? null;
    const decision = this.rule(() => resolveSubscriptionStart(open, request));
    // Sem preço publicado não há o que cobrar: nem chega a cadastrar o pagador.
    const prices = await this.prices();
    if (!prices.some((price) => price.plan === request.plan)) {
      throw new ConflictException(
        'Este plano ainda não está disponível para assinatura.',
      );
    }

    await this.provider(() =>
      gateway.registerCustomer({
        reference: account.id,
        // Cartão: o pagador é quem está impresso no cartão.
        name: request.card?.name ?? account.name,
        email: account.email,
        cpfCnpj: request.cpfCnpj,
      }),
    );
    if (request.card) {
      const card = request.card;
      await this.provider(() => gateway.updateCustomer(account.id, card));
    }

    const local =
      decision === 'resume' && open
        ? open
        : await this.rule(() =>
            this.repo.createSubscription(account, {
              plan: request.plan,
              method: request.method,
              // UUID com hífens cabe no formato aceito pelo serviço (12–128).
              idempotencyKey: randomUUID(),
            }),
          );

    let remote: ProviderSubscription;
    try {
      remote = await gateway.createSubscription({
        reference: account.id,
        plan: request.plan,
        method: request.method,
        idempotencyKey: local.idempotencyKey,
        ...(request.encryptedCard
          ? { encryptedCard: request.encryptedCard, remoteIp: remoteIp! }
          : {}),
      });
    } catch (error) {
      // Recusa definitiva: libera a conta para um novo pedido. Falha de rede ou
      // 5xx fica em CREATING e a próxima tentativa reutiliza a mesma chave.
      if (
        error instanceof PaymentsProviderError &&
        error.status >= 400 &&
        error.status < 500
      ) {
        await this.repo.markFailed(account, local.id);
      }
      throw this.translate(error);
    }
    // Traz a primeira mensalidade (QR do PIX ou cobrança do cartão já processada).
    remote = await gateway.reconcileSubscription(remote.id).catch(() => remote);

    const today = brazilDate(this.clock());
    const status = await this.persist(
      account,
      subscriptions.some((s) => s.id === local.id)
        ? subscriptions
        : [local, ...subscriptions],
      [toUpdate(local, remote)],
      today,
      false,
    );
    const pix =
      request.method === 'PIX'
        ? await this.pendingPix(remote.id).catch(() => null)
        : null;
    return { ...status, pix };
  }

  async pix(account: Account): Promise<PixCharge> {
    this.requireGateway();
    const subscriptions = await this.repo.listSubscriptions(account);
    const open = subscriptions.find(
      (s) =>
        isOpenSubscription(s.status) &&
        s.method === 'PIX' &&
        s.providerSubscriptionId,
    );
    if (!open) throw new NotFoundException('Nenhuma assinatura PIX em aberto.');
    const charge = await this.pendingPix(open.providerSubscriptionId!);
    if (!charge) throw new NotFoundException('Nenhuma cobrança PIX pendente.');
    return charge;
  }

  /** Histórico de cobranças de todas as assinaturas da conta, mais recente primeiro. */
  async payments(account: Account): Promise<PaymentHistoryItem[]> {
    const gateway = this.requireGateway();
    const subscriptions = (await this.repo.listSubscriptions(account)).filter(
      (s) => s.providerSubscriptionId,
    );
    // Uma assinatura sem resposta não esconde as cobranças das outras.
    const results = await Promise.allSettled(
      subscriptions.map(async (s) =>
        (
          await this.provider(() =>
            gateway.listPayments(s.providerSubscriptionId!),
          )
        ).map((p) => ({
          id: p.id,
          plan: s.plan,
          method: s.method,
          dueDate: p.dueDate,
          amountCents: p.amountCents,
          state: p.state,
          paidAt: p.paidAt ?? null,
          receiptUrl: p.receiptUrl ?? null,
        })),
      ),
    );
    const lists = results.flatMap((r) =>
      r.status === 'fulfilled' ? [r.value] : [],
    );
    const failed = results.find((r) => r.status === 'rejected');
    if (failed && !lists.length) throw failed.reason;
    return lists.flat().sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  }

  async cancel(account: Account): Promise<BillingStatus> {
    const gateway = this.requireGateway();
    const subscriptions = await this.repo.listSubscriptions(account);
    const open = subscriptions.find((s) => isOpenSubscription(s.status));
    if (!open) throw new NotFoundException('Nenhuma assinatura para cancelar.');
    const today = brazilDate(this.clock());
    const providerId =
      open.providerSubscriptionId ??
      (await this.recoverRemoteId(account, open));
    if (!providerId) {
      // Nunca chegou ao serviço: não há cobrança remota a cancelar.
      await this.repo.markFailed(account, open.id);
      return this.status(account);
    }
    const remote = await this.provider(() =>
      gateway.cancelSubscription(providerId),
    );
    return this.persist(
      account,
      subscriptions,
      [toUpdate(open, remote)],
      today,
      false,
    );
  }

  /** Reconsulta à força a assinatura aberta, sem esperar o cache (ação do suporte). */
  async reconcile(account: StatusAccount): Promise<BillingStatus> {
    const gateway = this.requireGateway();
    const subscriptions = await this.repo.listSubscriptions(account);
    const open = subscriptions.find(
      (s) => isOpenSubscription(s.status) && s.providerSubscriptionId,
    );
    if (!open)
      throw new NotFoundException('Nenhuma assinatura para reconsultar.');
    const remote = await this.provider(() =>
      gateway.reconcileSubscription(open.providerSubscriptionId!),
    );
    this.lastSync.set(account.id, { at: Date.now(), syncFailed: false });
    return this.persist(
      account,
      subscriptions,
      [toUpdate(open, remote)],
      brazilDate(this.clock()),
      false,
    );
  }

  /**
   * Antes de excluir a conta (BR-AUTH-005): cancela a assinatura aberta no serviço de
   * pagamentos para não seguir cobrando. Se não for possível cancelar, a exclusão não
   * acontece; o estudante tenta de novo ou fala com o suporte.
   */
  async cancelForDeletion(account: Account): Promise<void> {
    const subscriptions = await this.repo.listSubscriptions(account);
    const open = subscriptions.find((s) => isOpenSubscription(s.status));
    if (open) {
      const gateway = this.requireGateway();
      const providerId =
        open.providerSubscriptionId ??
        (await this.recoverRemoteId(account, open));
      if (providerId) {
        const remote = await this.provider(() =>
          gateway.cancelSubscription(providerId),
        );
        // Grava o id recuperado para o evento do cancelamento ser reconhecido depois.
        if (!open.providerSubscriptionId) {
          await this.repo.saveSync(
            account,
            [toUpdate(open, remote)],
            account.plan,
          );
        }
      }
    }
    await this.repo.rememberDeletedSubscriptions(account);
  }

  /**
   * Assinatura em CREATING sem id remoto: a criação pode ter chegado ao serviço e só a
   * resposta se perdeu. Repetir com a mesma chave devolve a assinatura existente (a
   * Aurora responde pela chave antes de exigir o cartão). 4xx = nada foi criado lá.
   */
  private async recoverRemoteId(
    account: Account,
    open: StoredSubscription,
  ): Promise<string | null> {
    try {
      const remote = await this.requireGateway().createSubscription({
        reference: account.id,
        plan: open.plan,
        method: open.method,
        idempotencyKey: open.idempotencyKey,
      });
      return remote.id;
    } catch (error) {
      if (
        error instanceof PaymentsProviderError &&
        error.status >= 400 &&
        error.status < 500
      ) {
        return null;
      }
      throw this.translate(error);
    }
  }

  async receiveGatewayEvent(input: unknown): Promise<{ applied: boolean }> {
    const event = readGatewayEvent(input);
    if (await this.repo.gatewayEventProcessed(event.id)) {
      return { applied: false };
    }
    const target = await this.repo.findGatewayEventTarget(event.subscriptionId);
    if (!target) {
      // Conta excluída: o cancelamento feito na exclusão volta como evento. Aceitar e
      // ignorar evita que o serviço de pagamentos reenvie para sempre.
      if (await this.repo.isDeletedSubscription(event.subscriptionId)) {
        return { applied: false };
      }
      throw new NotFoundException(
        'Assinatura do evento ainda não está vinculada a uma conta.',
      );
    }
    const gateway = this.requireGateway();
    const remote = await this.provider(() =>
      gateway.getSubscription(event.subscriptionId),
    );
    if (remote.id !== event.subscriptionId) {
      throw new ServiceUnavailableException(
        'O serviço de pagamentos devolveu uma assinatura divergente.',
      );
    }
    const subscriptions = await this.repo.listSubscriptions(target.account);
    const stored = subscriptions.find(
      (item) => item.id === target.localSubscriptionId,
    );
    if (!stored) {
      throw new NotFoundException('Assinatura local do evento não encontrada.');
    }
    await this.persist(
      target.account,
      subscriptions,
      [toUpdate(stored, remote)],
      brazilDate(this.clock()),
      false,
    );
    return {
      applied: await this.repo.recordGatewayEvent(
        event.id,
        target.localSubscriptionId,
      ),
    };
  }

  private needsRefresh(
    stored: StoredSubscription,
    today: string,
    now: Date,
  ): boolean {
    if (!stored.providerSubscriptionId) return false;
    if (
      stored.providerCheckedAt &&
      now.getTime() - new Date(stored.providerCheckedAt).getTime() <
        SUBSCRIPTION_SYNC_CACHE_MS
    ) {
      return false;
    }
    return isOpenSubscription(stored.status) || hasPaidAccess(stored, today);
  }

  private async persist(
    account: StatusAccount,
    subscriptions: readonly StoredSubscription[],
    updates: readonly SubscriptionStateUpdate[],
    today: string,
    syncFailed: boolean,
  ): Promise<BillingStatus> {
    const merged = subscriptions.map((stored) => {
      const update = updates.find((u) => u.id === stored.id);
      return update ? { ...stored, ...update } : stored;
    });
    // Sem resposta do serviço o plano não muda: nada de rebaixar ou promover às cegas.
    const plan = syncFailed ? account.plan : entitledPlan(merged, today);
    if (updates.length || plan !== account.plan) {
      await this.repo.saveSync(account, updates, plan);
    }
    const current =
      merged.find((s) => isOpenSubscription(s.status)) ??
      merged.find((s) => hasPaidAccess(s, today)) ??
      null;
    return {
      plan,
      subscription: current && {
        id: current.id,
        plan: current.plan,
        method: current.method,
        status: current.status,
        paidUntil: current.paidUntil,
        checkoutUrl: current.checkoutUrl,
        hasAccess: hasPaidAccess(current, today),
      },
      syncFailed,
    };
  }

  private async pendingPix(
    providerSubscriptionId: string,
  ): Promise<PixCharge | null> {
    const gateway = this.requireGateway();
    const payments = await this.provider(() =>
      gateway.listPayments(providerSubscriptionId),
    );
    const pending = payments
      .filter((p) => p.state === 'PENDING' || p.state === 'OVERDUE')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
    if (!pending) return null;
    return this.provider(() =>
      gateway.getPix(providerSubscriptionId, pending.id),
    );
  }

  private async prices(): Promise<ProviderPrice[]> {
    if (!this.gateway) return [];
    const now = Date.now();
    if (this.priceCache && now - this.priceCache.at < PRICE_CACHE_MS) {
      return this.priceCache.prices;
    }
    try {
      const prices = await this.gateway.listPrices();
      this.priceCache = { at: now, prices };
      return prices;
    } catch (error) {
      this.logger.warn(`billing prices unavailable: ${describe(error)}`);
      return [];
    }
  }

  private get repo(): BillingRepository {
    if (!this.repository) {
      throw new ServiceUnavailableException('DATABASE_URL is required');
    }
    return this.repository;
  }

  private requireGateway(): PaymentsGateway {
    if (!this.gateway) {
      throw new ServiceUnavailableException(
        'Assinaturas indisponíveis: o serviço de pagamentos não está configurado.',
      );
    }
    return this.gateway;
  }

  private rule<T>(operation: () => T): T {
    try {
      const result = operation();
      if (result instanceof Promise) {
        return result.catch((error: unknown) => {
          throw this.translate(error);
        }) as T;
      }
      return result;
    } catch (error) {
      throw this.translate(error);
    }
  }

  private async provider<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      throw this.translate(error);
    }
  }

  private translate(error: unknown): unknown {
    if (error instanceof HttpException) return error;
    if (error instanceof BillingRuleError) {
      return error.code === 'SUBSCRIPTION_OPEN'
        ? new ConflictException(error.message)
        : new BadRequestException(error.message);
    }
    if (!(error instanceof PaymentsProviderError)) return error;

    this.logger.warn(`payments provider error: ${describe(error)}`);
    if (error.status === 0 || error.status >= 500 || error.status === 401) {
      return new ServiceUnavailableException(
        'Os pagamentos estão indisponíveis agora. Tente de novo em instantes.',
      );
    }
    if (error.code === 'PRICE_NOT_CONFIGURED') {
      return new ConflictException(
        'Este plano ainda não está disponível para assinatura.',
      );
    }
    if (error.code === 'ASAAS_REJECTED') {
      return new BadRequestException(
        'O pagamento foi recusado. Confira os dados do cartão ou use outro.',
      );
    }
    if (error.status === 404) return new NotFoundException(error.message);
    if (error.status === 409) return new ConflictException(error.message);
    // 400/422: mensagens do serviço já são curtas e em português.
    return new BadRequestException(error.message);
  }
}

function readGatewayEvent(input: unknown): {
  id: string;
  subscriptionId: string;
} {
  const event =
    typeof input === 'object' && input !== null
      ? (input as Record<string, unknown>)
      : {};
  if (
    event.type !== 'ENTITLEMENT_CHANGED' ||
    typeof event.id !== 'string' ||
    !UUID_PATTERN.test(event.id) ||
    typeof event.subscriptionId !== 'string' ||
    !UUID_PATTERN.test(event.subscriptionId)
  ) {
    throw new BadRequestException('Evento de pagamento inválido.');
  }
  return { id: event.id, subscriptionId: event.subscriptionId };
}

function toUpdate(
  stored: StoredSubscription,
  remote: ProviderSubscription,
): SubscriptionStateUpdate {
  return {
    id: stored.id,
    providerSubscriptionId: remote.id,
    status: remote.status,
    paidUntil: remote.paidUntil,
    checkoutUrl: remote.checkoutUrl ?? stored.checkoutUrl,
    expected: { status: stored.status, paidUntil: stored.paidUntil },
  };
}

function describe(error: unknown): string {
  if (error instanceof PaymentsProviderError) {
    return `${error.code} (${error.status})`;
  }
  return error instanceof Error ? error.message : 'unknown';
}
