import type { AccountRole } from './auth-repository.js';

export const JOB_QUEUE = Symbol('JOB_QUEUE');

export type JobStatus =
  'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

export interface JobScope {
  userId: string;
  accountRole: AccountRole;
  organizationId: string;
}

export interface JobOptions extends JobScope {
  idempotencyKey?: string;
  delayMs?: number;
  queueName?: string;
  aggregateType: string;
  aggregateId: string;
  maxAttempts?: number;
  timeoutMs?: number;
  priority?: number;
}

export interface QueuedJob<T = Record<string, unknown>> {
  id: string;
  queueName: string;
  name: string;
  organizationId: string | null;
  ownerUserId: string | null;
  aggregateType: string;
  aggregateId: string;
  payload: T;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  timeoutMs: number;
  progress: number;
  progressMessage: string | null;
  result: Record<string, unknown> | null;
  availableAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  cancelRequestedAt: string | null;
  deadLetteredAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PublicJob = Omit<QueuedJob, 'payload'>;

export interface JobMetrics {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  cancelled: number;
  deadLetter: number;
  oldestPendingSeconds: number;
  estimatedWaitSeconds: number | null;
}

export interface JobQueue {
  enqueue<T>(name: string, payload: T, options: JobOptions): Promise<PublicJob>;
  list(scope: JobScope, limit?: number): Promise<PublicJob[]>;
  get(scope: JobScope, jobId: string): Promise<PublicJob | null>;
  cancel(scope: JobScope, jobId: string): Promise<PublicJob | null>;
  metrics(scope: JobScope): Promise<JobMetrics>;
  claim(
    workerId: string,
    queueName: string,
    leaseMs: number,
  ): Promise<QueuedJob | null>;
  progress(
    workerId: string,
    jobId: string,
    progress: number,
    message?: string,
  ): Promise<void>;
  isCancellationRequested(workerId: string, jobId: string): Promise<boolean>;
  complete(
    workerId: string,
    jobId: string,
    result?: Record<string, unknown>,
  ): Promise<void>;
  /** `retry: false` quando repetir dá o mesmo resultado (ex.: resposta final de serviço externo). */
  fail(
    workerId: string,
    job: QueuedJob,
    error: unknown,
    retry?: boolean,
  ): Promise<'RETRY' | 'DEAD_LETTER' | 'CANCELLED'>;
}
