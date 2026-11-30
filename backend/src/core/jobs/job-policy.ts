export function retryDelayMs(
  attempt: number,
  baseMs = 2_000,
  maxMs = 60_000,
): number {
  if (!Number.isInteger(attempt) || attempt < 1)
    throw new Error('attempt must be positive');
  return Math.min(maxMs, baseMs * 2 ** (attempt - 1));
}

export function normalizeProgress(value: number): number {
  if (!Number.isFinite(value)) throw new Error('progress must be finite');
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function safeJobError(error: unknown): string {
  const message = error instanceof Error ? error.message : 'job failed';
  return message.replace(/[\r\n\t]+/g, ' ').slice(0, 1000);
}
