import { Injectable } from '@nestjs/common';
import type { QueuedJob } from '../../core/ports/job-queue.js';
import {
  AgentDocumentService,
  type DocumentDiscoveryJobPayload,
  type DocumentIndexJobPayload,
} from '../../modules/agent/agent-document.service.js';

export interface JobExecutionContext {
  signal: AbortSignal;
  progress(value: number, message: string): Promise<void>;
}

@Injectable()
export class DocumentJobHandler {
  constructor(private readonly documents: AgentDocumentService) {}

  assertReady(): void {
    this.documents.assertWorkerReady();
  }

  supports(name: string): boolean {
    return (
      name === 'AGENT_DOCUMENT_INDEX' || name === 'AGENT_DOCUMENT_DISCOVERY'
    );
  }

  async handle(
    job: QueuedJob,
    context: JobExecutionContext,
  ): Promise<Record<string, unknown>> {
    if (!job.organizationId || !job.ownerUserId)
      throw new Error('tenant job scope is missing');
    if (job.name === 'AGENT_DOCUMENT_INDEX') {
      return this.documents.processIndexJob(
        job.organizationId,
        job.ownerUserId,
        job.payload as unknown as DocumentIndexJobPayload,
        context.signal,
        (value, message) => context.progress(value, message),
      );
    }
    if (job.name === 'AGENT_DOCUMENT_DISCOVERY') {
      return this.documents.processDiscoveryJob(
        job.organizationId,
        job.ownerUserId,
        job.payload as unknown as DocumentDiscoveryJobPayload,
        context.signal,
        (value, message) => context.progress(value, message),
      );
    }
    throw new Error(`unsupported job type: ${job.name}`);
  }
}
