import { Module } from '@nestjs/common';
import type { Sequelize } from 'sequelize';
import {
  ADMIN_REPOSITORY,
  CLOSED_BETA_MAILER,
  ADMIN_EMAIL_MAILER,
  type ClosedBetaMailer,
} from '../../core/ports/admin-repository.js';
import { SmtpAccountNotifier } from '../../infrastructure/email/smtp-account-notifier.js';
import { loadEmailConfig } from '../../platform/config/email-config.js';
import { ADMIN_ANALYTICS_REPOSITORY } from '../../core/ports/admin-analytics-repository.js';
import { PostgresAdminAnalyticsRepository } from '../../infrastructure/admin/postgres-admin-analytics.repository.js';
import { PostgresAdminRepository } from '../../infrastructure/admin/postgres-admin.repository.js';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { AuthModule } from '../auth/auth.module.js';
import { SubscriptionModule } from '../subscription/subscription.module.js';
import { SupportModule } from '../support/support.module.js';
import { AdminBillingService } from './admin-billing.service.js';
import { AdminPaymentsService } from './admin-payments.service.js';
import { PAYMENTS_OPERATIONS } from '../../core/ports/payments-gateway.js';
import { AuroraPaymentsGateway } from '../../infrastructure/payments/aurora-payments.gateway.js';
import { loadPaymentsConfig } from '../../platform/config/payments-config.js';
import { AdminController } from './admin.controller.js';
import { AdminDevinController } from './admin-devin.controller.js';
import { AdminDevinService } from './admin-devin.service.js';
import { AdminPredictionModelsController } from './admin-prediction-models.controller.js';
import { AdminPredictionModelsService } from './admin-prediction-models.service.js';
import { PostgresPredictionModelRepository } from '../../infrastructure/learning/postgres-prediction-model.repository.js';
import { DEVIN_AGENT } from '../../core/ports/devin-agent.js';
import type { DevinAgent } from '../../core/ports/devin-agent.js';
import { DEVIN_JOB_REPOSITORY } from '../../core/ports/devin-job-repository.js';
import type { DevinJobRepository } from '../../core/ports/devin-job-repository.js';
import { DevinApiClient } from '../../infrastructure/devin/devin-api.client.js';
import { PostgresDevinJobRepository } from '../../infrastructure/devin/postgres-devin-job.repository.js';
import { loadDevinConfig } from '../../platform/config/devin-config.js';
import {
  AdminDashboardService,
  REQUEST_METRICS,
  SYSTEM_READER,
  WEB_VITALS_METRICS,
} from './admin-dashboard.service.js';
import {
  readSystemInfo,
  requestMetrics,
  webVitals,
} from '../../platform/observability/request-metrics.js';
import { WebVitalsController } from './web-vitals.controller.js';
import { AdminGuard } from './admin.guard.js';
import { AdminService } from './admin.service.js';

import { CONTENT_IMPORT_REPOSITORY } from '../../core/ports/content-import-repository.js';
import { PostgresContentImportRepository } from '../../infrastructure/learning/postgres-content-import.repository.js';

@Module({
  imports: [AuthModule, SupportModule, SubscriptionModule],
  controllers: [
    AdminController,
    AdminDevinController,
    AdminPredictionModelsController,
    WebVitalsController,
  ],
  providers: [
    AdminGuard,
    AdminService,
    AdminDashboardService,
    AdminBillingService,
    AdminPaymentsService,
    {
      provide: PAYMENTS_OPERATIONS,
      useFactory: () => {
        const config = loadPaymentsConfig();
        return config ? new AuroraPaymentsGateway(config) : null;
      },
    },
    {
      provide: DEVIN_AGENT,
      useFactory: () => {
        const config = loadDevinConfig();
        return config ? new DevinApiClient(config) : null;
      },
    },
    {
      provide: DEVIN_JOB_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresDevinJobRepository(new RlsDatabaseContext(sequelize))
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: AdminDevinService,
      useFactory: (
        repository: DevinJobRepository | null,
        agent: DevinAgent | null,
      ) => new AdminDevinService(repository, agent),
      inject: [DEVIN_JOB_REPOSITORY, DEVIN_AGENT],
    },
    {
      provide: AdminPredictionModelsService,
      useFactory: (sequelize: Sequelize | null) =>
        new AdminPredictionModelsService(
          sequelize
            ? new PostgresPredictionModelRepository(
                new RlsDatabaseContext(sequelize),
              )
            : null,
        ),
      inject: [DATABASE_SEQUELIZE],
    },
    { provide: REQUEST_METRICS, useValue: requestMetrics },
    { provide: WEB_VITALS_METRICS, useValue: webVitals },
    { provide: SYSTEM_READER, useValue: () => readSystemInfo() },
    {
      provide: ADMIN_ANALYTICS_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresAdminAnalyticsRepository(
              new RlsDatabaseContext(sequelize),
            )
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      // Sem SMTP o convite fica registrado e o painel avisa que o e-mail não saiu.
      provide: CLOSED_BETA_MAILER,
      useFactory: (): ClosedBetaMailer | null => {
        const config = loadEmailConfig();
        return config.smtp ? new SmtpAccountNotifier(config) : null;
      },
    },
    // Mesma conta SMTP do closed beta: um transporte só.
    { provide: ADMIN_EMAIL_MAILER, useExisting: CLOSED_BETA_MAILER },
    {
      provide: CONTENT_IMPORT_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresContentImportRepository(
              new RlsDatabaseContext(sequelize),
            )
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: ADMIN_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresAdminRepository(new RlsDatabaseContext(sequelize))
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
  ],
})
export class AdminModule {}
