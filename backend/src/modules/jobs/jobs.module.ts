import { Global, Module } from '@nestjs/common';
import type { Sequelize } from 'sequelize';
import { JOB_QUEUE } from '../../core/ports/job-queue.js';
import { PostgresJobQueue } from '../../infrastructure/jobs/postgres-job-queue.js';
import {
  DATABASE_SEQUELIZE,
  DatabaseModule,
} from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { AuthModule } from '../auth/auth.module.js';
import { OrganizationModule } from '../organization/organization.module.js';
import { JobsController } from './jobs.controller.js';

@Global()
@Module({
  imports: [DatabaseModule, AuthModule, OrganizationModule],
  controllers: [JobsController],
  providers: [
    {
      provide: JOB_QUEUE,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresJobQueue(new RlsDatabaseContext(sequelize))
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
  ],
  exports: [JOB_QUEUE],
})
export class JobsModule {}
