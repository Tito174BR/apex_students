import { RequestMetrics } from '../../core/admin/performance.js';
import { WebVitalsMetrics } from '../../core/admin/web-vitals.js';
import type { NextFunction, Request, Response } from 'express';
import { freemem, totalmem } from 'node:os';
import { readFileSync } from 'node:fs';

/** Uma só medição por processo: cada réplica da API enxerga o próprio tráfego (ver docs/OPERACAO.md). */
export const requestMetrics = new RequestMetrics();
/** Web Vitals enviadas pelos navegadores (BR-ADMIN-008), também por réplica. */
export const webVitals = new WebVitalsMetrics();
export const startedAt = Date.now();

const IGNORED = /\/health(\/|$)/;

/** Mede cada requisição ao terminar. Só observa: não decide nada nem altera a resposta. */
export function metricsMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const begin = process.hrtime.bigint();
  res.on('finish', () => {
    const path = (req.route as { path?: string } | undefined)?.path;
    // Sem rota casada (404), agrupa tudo num só nome para não criar uma linha por endereço.
    const route =
      typeof path === 'string' ? `${req.baseUrl}${path}` : '(sem rota)';
    if (IGNORED.test(route)) return;
    requestMetrics.record({
      route: `${req.method} ${route}`,
      status: res.statusCode,
      durationMs: Number(process.hrtime.bigint() - begin) / 1e6,
      at: Date.now(),
    });
  });
  next();
}

/** Limite de memória do contêiner (cgroup v2/v1); sem limite, a memória da máquina. */
export function memoryLimitBytes(): number {
  for (const file of [
    '/sys/fs/cgroup/memory.max',
    '/sys/fs/cgroup/memory/memory.limit_in_bytes',
  ]) {
    try {
      const value = Number(readFileSync(file, 'utf8').trim());
      if (Number.isFinite(value) && value > 0 && value < totalmem())
        return value;
    } catch {
      // arquivo inexistente: tenta o próximo
    }
  }
  return totalmem();
}

export interface SystemInfo {
  rssBytes: number;
  heapUsedBytes: number;
  heapTotalBytes: number;
  limitBytes: number;
  freeBytes: number;
  uptimeSec: number;
}

export function readSystemInfo(now = Date.now()): SystemInfo {
  const memory = process.memoryUsage();
  return {
    rssBytes: memory.rss,
    heapUsedBytes: memory.heapUsed,
    heapTotalBytes: memory.heapTotal,
    limitBytes: memoryLimitBytes(),
    freeBytes: freemem(),
    uptimeSec: Math.round((now - startedAt) / 1000),
  };
}

/** Amostra a memória a cada minuto, para o gráfico ter ponto mesmo sem tráfego. */
export function startMemorySampler(): NodeJS.Timeout {
  const sample = () =>
    requestMetrics.sampleMemory(Date.now(), process.memoryUsage().rss);
  sample();
  return setInterval(sample, 60_000).unref();
}
