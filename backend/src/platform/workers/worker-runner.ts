import { Inject, Injectable, Logger } from '@nestjs/common';
import { setTimeout as delay } from 'node:timers/promises';
import {
  JOB_QUEUE,
  type JobQueue,
  type QueuedJob,
} from '../../core/ports/job-queue.js';
import type { WorkerConfig } from '../config/worker-config.js';
import { CatalogResearchJobHandler } from './catalog-research-job-handler.js';
import { DocumentJobHandler } from './document-job-handler.js';

export const WORKER_CONFIG = Symbol('WORKER_CONFIG');

@Injectable()
export class WorkerRunner {
  private readonly logger = new Logger(WorkerRunner.name);
  private stopping = false;
  private lastPollAt = Date.now();

  constructor(
    @Inject(JOB_QUEUE) private readonly jobs: JobQueue | null,
    @Inject(WORKER_CONFIG) private readonly config: WorkerConfig,
    private readonly documents: DocumentJobHandler,
    private readonly research: CatalogResearchJobHandler,
  ) {}

  async start(): Promise<void> {
    if (!this.jobs) throw new Error('worker job database unavailable');
    this.documents.assertReady();
    this.logger.log(
      `worker ${this.config.workerId} consuming ${this.config.queueName} with concurrency ${this.config.concurrency}`,
    );
    await Promise.all(
      Array.from({ length: this.config.concurrency }, (_, index) =>
        this.loop(`${this.config.workerId}:${index + 1}`),
      ),
    );
  }

  stop(): void {
    this.stopping = true;
  }

  healthy(): boolean {
    return (
      Date.now() - this.lastPollAt < Math.max(30_000, this.config.pollMs * 5)
    );
  }

  private async loop(workerId: string): Promise<void> {
    while (!this.stopping) {
      this.lastPollAt = Date.now();
      const job = await this.queue().claim(
        workerId,
        this.config.queueName,
        this.config.leaseMs,
      );
      if (!job) {
        await delay(this.config.pollMs);
        continue;
      }
      await this.execute(workerId, job);
    }
  }

  private async execute(workerId: string, job: QueuedJob): Promise<void> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () =>
        controller.abort(new Error(`job timed out after ${job.timeoutMs}ms`)),
      job.timeoutMs,
    );
    const cancellation = setInterval(() => {
      void this.queue()
        .isCancellationRequested(workerId, job.id)
        .then((requested) => {
          if (requested && !controller.signal.aborted)
            controller.abort(new Error('job cancelled'));
        })
        .catch((error) =>
          this.logger.warn(`cancellation check failed: ${name(error)}`),
        );
    }, 1_000);
    cancellation.unref();
    try {
      const handler = [this.documents, this.research].find((h) =>
        h.supports(job.name),
      );
      if (!handler) throw new Error(`unsupported job type: ${job.name}`);
      const result = await handler.handle(job, {
        signal: controller.signal,
        progress: (value, message) =>
          this.queue().progress(workerId, job.id, value, message),
      });
      await this.queue().complete(workerId, job.id, result);
      this.logger.log(`job ${job.id} completed`);
    } catch (error) {
      const outcome = await this.queue().fail(workerId, job, error);
      this.logger.warn(
        `job ${job.id} ${outcome.toLowerCase()}: ${name(error)}`,
      );
    } finally {
      clearTimeout(timeout);
      clearInterval(cancellation);
    }
  }

  private queue(): JobQueue {
    if (!this.jobs) throw new Error('worker job database unavailable');
    return this.jobs;
  }
}

function name(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
