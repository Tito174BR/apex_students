import { Module } from '@nestjs/common';
import { FileDocumentSplitter } from '../../infrastructure/content/document-splitter.js';
import type { Sequelize } from 'sequelize';
import {
  AGENT_DOCUMENT_REPOSITORY,
  type AgentDocumentRepository,
} from '../../core/ports/agent-document-repository.js';
import { JOB_QUEUE, type JobQueue } from '../../core/ports/job-queue.js';
import {
  OBJECT_STORAGE,
  type ObjectStorage,
} from '../../core/ports/object-storage.js';
import {
  WEB_CONTENT_EXTRACTOR,
  type WebContentExtractor,
} from '../../core/ports/web-content-extractor.js';
import { PostgresAgentDocumentRepository } from '../../infrastructure/ai/postgres-agent-document.repository.js';
import { ApexRagClient } from '../../infrastructure/ai/apex-rag.client.js';
import { FirecrawlClient } from '../../infrastructure/content/firecrawl.client.js';
import { StorageModule } from '../../infrastructure/storage/storage.module.js';
import { AgentDocumentService } from '../../modules/agent/agent-document.service.js';
import { APEX_RAG_CLIENT } from '../../modules/agent/agent.module.js';
import { JobsModule } from '../../modules/jobs/jobs.module.js';
import { AI_PROVIDER, type AiProvider } from '../../core/ports/ai-provider.js';
import {
  CATALOG_IMPORT_REPOSITORY,
  type CatalogImportRepository,
} from '../../core/ports/catalog-import-repository.js';
import { AiProviderRouter } from '../../infrastructure/ai/ai-provider.router.js';
import { PostgresCatalogImportRepository } from '../../infrastructure/content/postgres-catalog-import.repository.js';
import { AiWebResearcher } from '../../infrastructure/research/ai-web-researcher.js';
import { FirecrawlResearcher } from '../../infrastructure/research/firecrawl-researcher.js';
import { CatalogResearchService } from '../../modules/content/catalog-research.service.js';
import { ContentImportService } from '../../modules/content/content-import.service.js';
import { loadAiConfig } from '../config/ai-config.js';
import { loadResearchConfig } from '../config/research-config.js';
import { CatalogResearchJobHandler } from './catalog-research-job-handler.js';
import { loadAgentConfig } from '../config/agent-config.js';
import { loadFirecrawlConfig } from '../config/firecrawl-config.js';
import {
  DATABASE_SEQUELIZE,
  DatabaseModule,
} from '../database/database.module.js';
import { RlsDatabaseContext } from '../database/rls-database-context.js';
import { loadWorkerConfig } from '../config/worker-config.js';
import { DocumentJobHandler } from './document-job-handler.js';
import { WORKER_CONFIG, WorkerRunner } from './worker-runner.js';

@Module({
  imports: [DatabaseModule, StorageModule, JobsModule],
  providers: [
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
      provide: AI_PROVIDER,
      useFactory: () => AiProviderRouter.fromConfig(loadAiConfig()),
    },
    {
      provide: CatalogResearchService,
      useFactory: (
        jobs: JobQueue | null,
        storage: ObjectStorage | null,
        imports: CatalogImportRepository | null,
        ai: AiProvider,
        rag: ApexRagClient | null,
      ) => {
        const research = loadResearchConfig();
        return new CatalogResearchService({
          jobs,
          organizations: null,
          storage,
          imports: new ContentImportService(imports, storage),
          // `ai`: o Groq busca e lê com a ferramenta embutida. `firecrawl`: o Firecrawl busca e
          // lê as páginas e a IA só extrai as matérias.
          browser:
            research?.provider === 'ai' ? new AiWebResearcher(research) : null,
          researcher:
            research?.provider === 'firecrawl'
              ? new FirecrawlResearcher(research)
              : null,
          ai,
          extractor: rag,
        });
      },
      inject: [
        JOB_QUEUE,
        OBJECT_STORAGE,
        CATALOG_IMPORT_REPOSITORY,
        AI_PROVIDER,
        APEX_RAG_CLIENT,
      ],
    },
    DocumentJobHandler,
    CatalogResearchJobHandler,
    WorkerRunner,
    { provide: WORKER_CONFIG, useFactory: loadWorkerConfig },
  ],
  exports: [WorkerRunner, WORKER_CONFIG],
})
export class WorkerModule {}
