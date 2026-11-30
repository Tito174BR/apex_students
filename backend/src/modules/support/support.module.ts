import { Module } from '@nestjs/common';
import type { Sequelize } from 'sequelize';
import {
  SUPPORT_MAILER,
  SUPPORT_REPOSITORY,
  type SupportMailer,
} from '../../core/ports/support-repository.js';
import { PostgresSupportRepository } from '../../infrastructure/support/postgres-support.repository.js';
import { SmtpSupportMailer } from '../../infrastructure/support/smtp-support-mailer.js';
import { loadEmailConfig } from '../../platform/config/email-config.js';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { SupportController } from './support.controller.js';
import { SupportService } from './support.service.js';

@Module({
  controllers: [SupportController],
  providers: [
    {
      provide: SUPPORT_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresSupportRepository(new RlsDatabaseContext(sequelize))
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      // Sem SMTP a resposta só fica guardada no ticket (e aparece como "não enviada por e-mail").
      provide: SUPPORT_MAILER,
      useFactory: (): SupportMailer | null => {
        const config = loadEmailConfig();
        return config.smtp ? new SmtpSupportMailer(config) : null;
      },
    },
    SupportService,
  ],
  exports: [SupportService],
})
export class SupportModule {}
