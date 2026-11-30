import { Module } from '@nestjs/common';
import { FileDocumentSplitter } from '../../infrastructure/content/document-splitter.js';
import type { Sequelize } from 'sequelize';
import { AuthModule } from '../auth/auth.module.js';
import { OrganizationModule } from '../organization/organization.module.js';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { AGENT_MEMORY_REPOSITORY } from '../../core/ports/agent-memory-repository.js';
import { PostgresAgentMemoryRepository } from '../../infrastructure/ai/postgres-agent-memory.repository.js';
import { AgentMemoryController } from './agent-memory.controller.js';
import {
  AGENT_DOCUMENT_REPOSITORY,
  type AgentDocumentRepository,
} from '../../core/ports/agent-document-repository.js';
import { PostgresAgentDocumentRepository } from '../../infrastructure/ai/postgres-agent-document.repository.js';
import {
  OBJECT_STORAGE,
  type ObjectStorage,
} from '../../core/ports/object-storage.js';
import { loadAgentConfig } from '../../platform/config/agent-config.js';
import { ApexRagClient } from '../../infrastructure/ai/apex-rag.client.js';
import { AgentDocumentService } from './agent-document.service.js';
import { AgentDocumentController } from './agent-document.controller.js';
import { AgentAccountCleanup } from './agent-account-cleanup.js';
import {
  WEB_CONTENT_EXTRACTOR,
  type WebContentExtractor,
} from '../../core/ports/web-content-extractor.js';
import { loadFirecrawlConfig } from '../../platform/config/firecrawl-config.js';
import { FirecrawlClient } from '../../infrastructure/content/firecrawl.client.js';
import { JOB_QUEUE, type JobQueue } from '../../core/ports/job-queue.js';
import { JobsModule } from '../jobs/jobs.module.js';

export const APEX_RAG_CLIENT = Symbol('APEX_RAG_CLIENT');

@Module({
  imports: [AuthModule, OrganizationModule, JobsModule],
  controllers: [AgentMemoryController, AgentDocumentController],
  providers: [
    {
      provide: AGENT_MEMORY_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresAgentMemoryRepository(new RlsDatabaseContext(sequelize))
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: AGENT_DOCUMENT_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresAgentDocumentRepository(
              new RlsDatabaseContext(sequelize),
            )
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: APEX_RAG_CLIENT,
      useFactory: () => {
        const config = loadAgentConfig();
        return config ? new ApexRagClient(config) : null;
      },
    },
    {
      provide: WEB_CONTENT_EXTRACTOR,
      useFactory: () => {
        const config = loadFirecrawlConfig();
        return config ? new FirecrawlClient(config) : null;
      },
    },
    {
      provide: AgentDocumentService,
      useFactory: (
        repository: AgentDocumentRepository | null,
        storage: ObjectStorage | null,
        rag: ApexRagClient | null,
        extractor: WebContentExtractor | null,
        jobs: JobQueue | null,
      ) =>
        new AgentDocumentService(
          repository,
          storage,
          rag,
          extractor,
          jobs,
          new FileDocumentSplitter(),
        ),
      inject: [
        AGENT_DOCUMENT_REPOSITORY,
        OBJECT_STORAGE,
        APEX_RAG_CLIENT,
        WEB_CONTENT_EXTRACTOR,
        JOB_QUEUE,
      ],
    },
    {
      provide: AgentAccountCleanup,
      useFactory: (
        repository: AgentDocumentRepository | null,
        storage: ObjectStorage | null,
        rag: ApexRagClient | null,
      ) => new AgentAccountCleanup(repository, storage, rag),
      inject: [AGENT_DOCUMENT_REPOSITORY, OBJECT_STORAGE, APEX_RAG_CLIENT],
    },
  ],
  exports: [
    AGENT_MEMORY_REPOSITORY,
    AGENT_DOCUMENT_REPOSITORY,
    APEX_RAG_CLIENT,
    WEB_CONTENT_EXTRACTOR,
    AgentDocumentService,
    AgentAccountCleanup,
  ],
})
export class AgentModule {}
