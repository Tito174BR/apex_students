import { Global, Module } from '@nestjs/common';
import { JOB_QUEUE } from '../../core/ports/job-queue.js';
import { DATABASE_POOL } from '../database/database.module.js';
import { PostgresJobQueue } from './postgres-job-queue.js';

@Global()
@Module({
  providers: [
    {
      provide: JOB_QUEUE,
      inject: [DATABASE_POOL],
      useFactory: (pool: ConstructorParameters<typeof PostgresJobQueue>[0]) =>
        new PostgresJobQueue(pool),
    },
  ],
  exports: [JOB_QUEUE],
})
export class JobsModule {}
