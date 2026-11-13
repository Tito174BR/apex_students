import { Module } from '@nestjs/common';
import { DATABASE_POOL } from '../../platform/database/database.module.js';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import { OnboardingController } from './onboarding.controller.js';
import { OnboardingCatalogRepository } from './onboarding.catalog.repository.js';

@Module({
  controllers: [OnboardingController],
  providers: [
    {
      provide: AuthContextRepository,
      inject: [DATABASE_POOL],
      useFactory: (
        pool: ConstructorParameters<typeof AuthContextRepository>[0],
      ) => new AuthContextRepository(pool),
    },
    {
      provide: OnboardingCatalogRepository,
      inject: [DATABASE_POOL],
      useFactory: (
        pool: ConstructorParameters<typeof OnboardingCatalogRepository>[0],
      ) => new OnboardingCatalogRepository(pool),
    },
  ],
})
export class OnboardingModule {}
