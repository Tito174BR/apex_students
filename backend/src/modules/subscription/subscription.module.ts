import { Module } from '@nestjs/common';
import type { Sequelize } from 'sequelize';
import {
  BILLING_REPOSITORY,
  PAYMENT_REMINDER_MAILER,
  type BillingRepository,
  type PaymentReminderMailer,
} from '../../core/ports/billing-repository.js';
import {
  PAYMENTS_GATEWAY,
  type PaymentsGateway,
} from '../../core/ports/payments-gateway.js';
import { PostgresBillingRepository } from '../../infrastructure/billing/postgres-billing.repository.js';
import { SmtpAccountNotifier } from '../../infrastructure/email/smtp-account-notifier.js';
import { AuroraPaymentsGateway } from '../../infrastructure/payments/aurora-payments.gateway.js';
import { loadEmailConfig } from '../../platform/config/email-config.js';
import {
  loadPaymentsConfig,
  loadPaymentsWebhookToken,
  PAYMENTS_WEBHOOK_TOKEN,
} from '../../platform/config/payments-config.js';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { AuthModule } from '../auth/auth.module.js';
import { BillingService } from './billing.service.js';
import { PaymentReminderService } from './payment-reminder.service.js';
import {
  BillingEventsController,
  CurrentPlanController,
  PublicPlansController,
  SubscriptionController,
} from './subscription.controller.js';

@Module({
  imports: [AuthModule],
  controllers: [
    BillingEventsController,
    PublicPlansController,
    CurrentPlanController,
    SubscriptionController,
  ],
  providers: [
    {
      provide: PAYMENTS_WEBHOOK_TOKEN,
      useFactory: () => loadPaymentsWebhookToken(),
    },
    {
      provide: PAYMENTS_GATEWAY,
      useFactory: () => {
        const config = loadPaymentsConfig();
        return config ? new AuroraPaymentsGateway(config) : null;
      },
    },
    {
      provide: BILLING_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresBillingRepository(new RlsDatabaseContext(sequelize))
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: BillingService,
      useFactory: (
        repository: BillingRepository | null,
        gateway: PaymentsGateway | null,
      ) => new BillingService(repository, gateway),
      inject: [BILLING_REPOSITORY, PAYMENTS_GATEWAY],
    },
    {
      // Sem SMTP não há lembrete: a cobrança segue visível em Planos no app.
      provide: PAYMENT_REMINDER_MAILER,
      useFactory: (): PaymentReminderMailer | null => {
        const config = loadEmailConfig();
        return config.smtp ? new SmtpAccountNotifier(config) : null;
      },
    },
    {
      provide: PaymentReminderService,
      useFactory: (
        repository: BillingRepository | null,
        billing: BillingService,
        mailer: PaymentReminderMailer | null,
      ) => new PaymentReminderService(repository, billing, mailer),
      inject: [BILLING_REPOSITORY, BillingService, PAYMENT_REMINDER_MAILER],
    },
  ],
  exports: [BillingService, PAYMENT_REMINDER_MAILER],
})
export class SubscriptionModule {}
