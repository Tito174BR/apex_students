import { Module } from '@nestjs/common';
import type { Sequelize } from 'sequelize';
import { PostgresFeedbackRepository } from '../../infrastructure/feedback/postgres-feedback.repository.js';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { AuthModule } from '../auth/auth.module.js';
import { FeedbackController } from './feedback.controller.js';
import { FeedbackService } from './feedback.service.js';

@Module({
  imports: [AuthModule],
  controllers: [FeedbackController],
  providers: [
    {
      provide: FeedbackService,
      useFactory: (sequelize: Sequelize | null) =>
        new FeedbackService(
          sequelize
            ? new PostgresFeedbackRepository(new RlsDatabaseContext(sequelize))
            : null,
        ),
      inject: [DATABASE_SEQUELIZE],
    },
  ],
})
export class FeedbackModule {}
