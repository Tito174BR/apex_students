import { Module } from '@nestjs/common';
import { DATABASE_POOL } from '../../platform/database/database.module.js';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import { PlansController } from './plans.controller.js';
import { PlansRepository } from './plans.repository.js';
import { PlanUsageRepository } from './plan-usage.repository.js';

@Module({
  controllers: [PlansController],
  providers: [
    {
      provide: PlansRepository,
      inject: [DATABASE_POOL],
      useFactory: (pool: ConstructorParameters<typeof PlansRepository>[0]) =>
        new PlansRepository(pool),
    },
    {
      provide: AuthContextRepository,
      inject: [DATABASE_POOL],
      useFactory: (
        pool: ConstructorParameters<typeof AuthContextRepository>[0],
      ) => new AuthContextRepository(pool),
    },
    {
      provide: PlanUsageRepository,
      inject: [DATABASE_POOL],
      useFactory: (
        pool: ConstructorParameters<typeof PlanUsageRepository>[0],
      ) => new PlanUsageRepository(pool),
    },
  ],
})
export class PlansModule {}
