import { Module } from '@nestjs/common';
import type { Sequelize } from 'sequelize';
import { AuthModule } from '../auth/auth.module.js';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { ORGANIZATION_REPOSITORY } from '../../core/ports/organization-repository.js';
import { PostgresOrganizationRepository } from '../../infrastructure/identity/postgres-organization.repository.js';
import { OrganizationController } from './organization.controller.js';
import { OrganizationGuard } from './organization.guard.js';

@Module({
  imports: [AuthModule],
  controllers: [OrganizationController],
  providers: [
    {
      provide: ORGANIZATION_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresOrganizationRepository(
              new RlsDatabaseContext(sequelize),
            )
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    OrganizationGuard,
  ],
  exports: [ORGANIZATION_REPOSITORY, OrganizationGuard],
})
export class OrganizationModule {}
