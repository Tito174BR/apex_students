import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { validateReason } from '../../core/admin/admin-policy.js';
import {
  ADMIN_REPOSITORY,
  type AdminRepository,
} from '../../core/ports/admin-repository.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import {
  PAYMENT_REMINDER_MAILER,
  type PaymentReminderMailer,
} from '../../core/ports/billing-repository.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';
import { isPaymentPending } from '../../core/subscription/payment-reminder.js';
import { PLAN_CATALOG } from '../../core/subscription/plan-catalog.js';
import {
  BillingService,
  type BillingStatus,
  type PaymentHistoryItem,
} from '../subscription/billing.service.js';

export const ADMIN_BILLING_ACTIONS = ['reconcile', 'cancel', 'remind'] as const;
export type AdminBillingAction = (typeof ADMIN_BILLING_ACTIONS)[number];

const AUDIT_ACTION: Record<AdminBillingAction, string> = {
  reconcile: 'BILLING_RECONCILE',
  cancel: 'BILLING_CANCEL',
  remind: 'BILLING_REMIND',
};

export interface AdminUserBilling extends BillingStatus {
  payments: PaymentHistoryItem[];
  /** O histórico não veio do serviço de pagamentos; o status acima é o último salvo. */
  paymentsFailed: boolean;
}

/**
 * Assinatura de um aluno vista pelo suporte. Reaproveita o BillingService, então
 * valem as mesmas regras do app (BR-SUBSCRIPTION-*); cada ação exige motivo e fica
 * na auditoria (BR-ADMIN-003/004). O banco roda como o próprio aluno (RLS).
 */
@Injectable()
export class AdminBillingService {
  private readonly logger = new Logger(AdminBillingService.name);

  constructor(
    @Inject(ADMIN_REPOSITORY)
    private readonly repository: AdminRepository | null,
    private readonly billing: BillingService,
    @Optional()
    @Inject(PAYMENT_REMINDER_MAILER)
    private readonly mailer: PaymentReminderMailer | null = null,
  ) {}

  async detail(admin: AuthAccount, userId: string): Promise<AdminUserBilling> {
    const target = await this.target(admin, userId);
    const status = await this.billing.status(target);
    if (!status.subscription) {
      return { ...status, payments: [], paymentsFailed: false };
    }
    try {
      return {
        ...status,
        payments: await this.billing.payments(target),
        paymentsFailed: false,
      };
    } catch (error) {
      this.logger.warn(`admin billing history failed: ${describe(error)}`);
      return { ...status, payments: [], paymentsFailed: true };
    }
  }

  async act(
    admin: AuthAccount,
    userId: string,
    action: string,
    body: Record<string, unknown>,
  ): Promise<AdminUserBilling> {
    if (!ADMIN_BILLING_ACTIONS.includes(action as AdminBillingAction)) {
      throw new NotFoundException('Ação de pagamento desconhecida.');
    }
    const kind = action as AdminBillingAction;
    const reason = reasonOf(body);
    const target = await this.target(admin, userId);
    if (kind === 'reconcile') await this.billing.reconcile(target);
    if (kind === 'cancel') await this.billing.cancel(target);
    if (kind === 'remind') await this.remind(target);
    // Depois do efeito: a trilha não registra ação que não aconteceu.
    await this.repo().recordUserAction(
      admin.id,
      target.id,
      AUDIT_ACTION[kind],
      reason,
    );
    return this.detail(admin, target.id);
  }

  private async remind(target: Target): Promise<void> {
    if (!this.mailer) {
      throw new ServiceUnavailableException(
        'E-mail não configurado: o lembrete não pode sair.',
      );
    }
    const { subscription } = await this.billing.status(target);
    if (!subscription || !isPaymentPending(subscription.status)) {
      throw new ConflictException('Não há cobrança pendente para lembrar.');
    }
    await this.mailer.sendPaymentReminder({
      email: target.email,
      name: target.name,
      planName: PLAN_CATALOG[subscription.plan].name,
      method: subscription.method,
    });
  }

  private async target(admin: AuthAccount, userId: string): Promise<Target> {
    if (!UUID_PATTERN.test(userId)) {
      throw new BadRequestException('Usuário inválido.');
    }
    const user = await this.repo().userDetail(admin.id, userId);
    if (!user) throw new NotFoundException('Usuário não encontrado.');
    return {
      id: user.id,
      role: user.role as AuthAccount['role'],
      name: user.name,
      email: user.email,
      plan: user.paidPlan,
    };
  }

  private repo(): AdminRepository {
    if (!this.repository) {
      throw new ServiceUnavailableException('O painel exige o banco de dados.');
    }
    return this.repository;
  }
}

type Target = Pick<AuthAccount, 'id' | 'role' | 'name' | 'email' | 'plan'>;

function reasonOf(body: Record<string, unknown>): string {
  try {
    return validateReason(body.reason);
  } catch (error) {
    throw new BadRequestException((error as Error).message);
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
