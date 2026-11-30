import { Module } from '@nestjs/common';
import type { Sequelize } from 'sequelize';
import type { OnboardingCatalogRepository } from '../../core/ports/onboarding-catalog-repository.js';
import { ONBOARDING_CATALOG_REPOSITORY } from '../../core/ports/onboarding-catalog-repository.js';
import { PostgresOnboardingCatalogRepository } from '../../infrastructure/catalog/postgres-onboarding-catalog.repository.js';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { AuthModule } from '../auth/auth.module.js';
import { OnboardingController } from './onboarding.controller.js';
import { OnboardingService } from './onboarding.service.js';

@Module({
  imports: [AuthModule],
  controllers: [OnboardingController],
  providers: [
    {
      provide: ONBOARDING_CATALOG_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresOnboardingCatalogRepository(
              new RlsDatabaseContext(sequelize),
            )
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: OnboardingService,
      useFactory: (repository: OnboardingCatalogRepository | null) =>
        new OnboardingService(repository),
      inject: [ONBOARDING_CATALOG_REPOSITORY],
    },
  ],
})
export class OnboardingModule {}
