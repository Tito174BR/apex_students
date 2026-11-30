export interface WorkerConfig {
  workerId: string;
  queueName: string;
  concurrency: number;
  pollMs: number;
  leaseMs: number;
  healthPort: number;
}

/**
 * Fila dos jobs de documentos. Quem divide o banco com outro ambiente (outra máquina, outra pessoa)
 * precisa de uma fila própria em `WORKER_QUEUE`: a API grava nela e só o worker com o mesmo nome a lê.
 */
export function queueNameFrom(env: NodeJS.ProcessEnv = process.env): string {
  return env.WORKER_QUEUE?.trim() || 'rag';
}

export function loadWorkerConfig(
  env: NodeJS.ProcessEnv = process.env,
): WorkerConfig {
  return {
    workerId:
      env.WORKER_ID?.trim() ||
      `${process.env.HOSTNAME?.trim() || 'local'}-${process.pid}`,
    queueName: queueNameFrom(env),
    concurrency: integer(env.WORKER_CONCURRENCY, 1, 1, 8),
    pollMs: integer(env.WORKER_POLL_MS, 1_000, 100, 30_000),
    leaseMs: integer(env.WORKER_LEASE_MS, 420_000, 5_000, 900_000),
    healthPort: integer(env.WORKER_HEALTH_PORT, 3_011, 1_024, 65_535),
  };
}

function integer(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max)
    throw new Error('invalid worker numeric configuration');
  return parsed;
}
