export interface JobOptions {
  idempotencyKey?: string;
  delayMs?: number;
}

export interface JobQueue {
  enqueue<T>(
    name: string,
    payload: T,
    options?: JobOptions,
  ): Promise<{ jobId: string }>;
}
