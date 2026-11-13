export interface JobOptions {
  idempotencyKey?: string;
  delayMs?: number;
}

export const JOB_QUEUE = Symbol('JOB_QUEUE');

export interface JobQueue {
  enqueue<T>(
    name: string,
    payload: T,
    options?: JobOptions,
  ): Promise<{ jobId: string }>;
}
