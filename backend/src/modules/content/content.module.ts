import { Module } from '@nestjs/common';
import type { Sequelize } from 'sequelize';
import type { CatalogImportRepository } from '../../core/ports/catalog-import-repository.js';
import { CATALOG_IMPORT_REPOSITORY } from '../../core/ports/catalog-import-repository.js';
import type { KnowledgeRepository } from '../../core/ports/knowledge-repository.js';
import { KNOWLEDGE_REPOSITORY } from '../../core/ports/knowledge-repository.js';
import type { ObjectStorage } from '../../core/ports/object-storage.js';
import { OBJECT_STORAGE } from '../../core/ports/object-storage.js';
import { PostgresCatalogImportRepository } from '../../infrastructure/content/postgres-catalog-import.repository.js';
import { PostgresKnowledgeRepository } from '../../infrastructure/content/postgres-knowledge.repository.js';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { JOB_QUEUE, type JobQueue } from '../../core/ports/job-queue.js';
import {
  ORGANIZATION_REPOSITORY,
  type OrganizationRepository,
} from '../../core/ports/organization-repository.js';
import { AuthModule } from '../auth/auth.module.js';
import { OrganizationModule } from '../organization/organization.module.js';
import { CatalogResearchController } from './catalog-research.controller.js';
import { CatalogResearchService } from './catalog-research.service.js';
import { ContentImportService } from './content-import.service.js';
import { ContentController } from './content.controller.js';
import { KnowledgeDocumentController } from './knowledge-document.controller.js';
import { KnowledgeDocumentService } from './knowledge-document.service.js';

@Module({
  imports: [AuthModule, OrganizationModule],
  controllers: [
    ContentController,
    CatalogResearchController,
    KnowledgeDocumentController,
  ],
  providers: [
    {
      provide: CATALOG_IMPORT_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresCatalogImportRepository(
              new RlsDatabaseContext(sequelize),
            )
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: KNOWLEDGE_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresKnowledgeRepository(new RlsDatabaseContext(sequelize))
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: ContentImportService,
      useFactory: (
        repository: CatalogImportRepository | null,
        storage: ObjectStorage | null,
      ) => new ContentImportService(repository, storage),
      inject: [CATALOG_IMPORT_REPOSITORY, OBJECT_STORAGE],
    },
    {
      // Na API enfileira, lista e cancela; o resto é no worker.
      provide: CatalogResearchService,
      useFactory: (
        jobs: JobQueue | null,
        organizations: OrganizationRepository | null,
        storage: ObjectStorage | null,
        imports: ContentImportService,
      ) =>
        new CatalogResearchService({
          jobs,
          organizations,
          storage,
          imports,
        }),
      inject: [
        JOB_QUEUE,
        ORGANIZATION_REPOSITORY,
        OBJECT_STORAGE,
        ContentImportService,
      ],
    },
    {
      provide: KnowledgeDocumentService,
      useFactory: (
        repository: KnowledgeRepository | null,
        storage: ObjectStorage | null,
      ) => new KnowledgeDocumentService(repository, storage),
      inject: [KNOWLEDGE_REPOSITORY, OBJECT_STORAGE],
    },
  ],
  exports: [KNOWLEDGE_REPOSITORY, CatalogResearchService],
})
export class ContentModule {}
