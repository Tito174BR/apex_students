import { Injectable } from '@nestjs/common';
import type { QueuedJob } from '../../core/ports/job-queue.js';
import {
  CATALOG_RESEARCH_JOB,
  CatalogResearchService,
} from '../../modules/content/catalog-research.service.js';
import type { JobExecutionContext } from './document-job-handler.js';

@Injectable()
export class CatalogResearchJobHandler {
  constructor(private readonly research: CatalogResearchService) {}

  supports(name: string): boolean {
    return name === CATALOG_RESEARCH_JOB;
  }

  handle(
    job: QueuedJob,
    context: JobExecutionContext,
  ): Promise<Record<string, unknown>> {
    return this.research.process(job, context.signal, context.progress);
  }
}
