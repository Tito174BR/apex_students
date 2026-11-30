import { Module } from '@nestjs/common';
import type { Sequelize } from 'sequelize';
import {
  TERMS_MAILER,
  TERMS_REPOSITORY,
  type TermsMailer,
  type TermsRepository,
} from '../../core/ports/terms-repository.js';
import { SmtpAccountNotifier } from '../../infrastructure/email/smtp-account-notifier.js';
import { PostgresTermsRepository } from '../../infrastructure/legal/postgres-terms.repository.js';
import { loadEmailConfig } from '../../platform/config/email-config.js';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { AdminGuard } from '../admin/admin.guard.js';
import { AuthModule } from '../auth/auth.module.js';
import { LegalController, TermsAdminController } from './legal.controller.js';
import { TermsService } from './terms.service.js';

@Module({
  imports: [AuthModule],
  controllers: [LegalController, TermsAdminController],
  providers: [
    AdminGuard,
    {
      provide: TERMS_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresTermsRepository(new RlsDatabaseContext(sequelize))
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      // Sem SMTP o aviso fica só dentro do app; o painel avisa que o e-mail não sai.
      provide: TERMS_MAILER,
      useFactory: (): TermsMailer | null => {
        const config = loadEmailConfig();
        return config.smtp ? new SmtpAccountNotifier(config) : null;
      },
    },
    {
      provide: TermsService,
      useFactory: (
        repository: TermsRepository | null,
        mailer: TermsMailer | null,
      ) => new TermsService(repository, mailer),
      inject: [TERMS_REPOSITORY, TERMS_MAILER],
    },
  ],
})
export class LegalModule {}
