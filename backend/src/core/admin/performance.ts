// Desempenho da API (BR-ADMIN-008): contagem de requisições, erros, latência e memória das
// últimas 24 h, em janelas de 5 minutos, guardadas na memória do processo. Regras puras (sem
// relógio nem Node): quem chama informa o instante, a rota e a duração.

export const BUCKET_MS = 5 * 60_000;
export const BUCKET_COUNT = 288; // 24 h
/** Limites (ms) das faixas do histograma de latência; acima do último cai na faixa de estouro. */
export const LATENCY_BOUNDS = [
  10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000, 10_000,
] as const;

interface RouteCell {
  requests: number;
  errors5xx: number;
  errors4xx: number;
  histogram: number[];
}

interface Bucket extends RouteCell {
  start: number;
  /** Maior memória residente vista na janela (bytes), 0 se não houve amostra. */
  rssBytes: number;
  routes: Map<string, RouteCell>;
}

const emptyHistogram = (): number[] =>
  new Array<number>(LATENCY_BOUNDS.length + 1).fill(0);

const cell = (): RouteCell => ({
  requests: 0,
  errors5xx: 0,
  errors4xx: 0,
  histogram: emptyHistogram(),
});

function binOf(durationMs: number): number {
  const index = LATENCY_BOUNDS.findIndex((bound) => durationMs <= bound);
  return index === -1 ? LATENCY_BOUNDS.length : index;
}

/** Percentil estimado pelo limite superior da faixa (nunca subestima); 0 sem amostras. */
export function percentile(histogram: number[], q: number): number {
  const total = histogram.reduce((sum, n) => sum + n, 0);
  if (total === 0) return 0;
  const target = Math.ceil(total * q);
  let seen = 0;
  for (let i = 0; i < histogram.length; i++) {
    seen += histogram[i] ?? 0;
    if (seen >= target) {
      return i < LATENCY_BOUNDS.length
        ? LATENCY_BOUNDS[i]!
        : LATENCY_BOUNDS[LATENCY_BOUNDS.length - 1]! * 2;
    }
  }
  return 0;
}

function merge(into: RouteCell, from: RouteCell): void {
  into.requests += from.requests;
  into.errors5xx += from.errors5xx;
  into.errors4xx += from.errors4xx;
  from.histogram.forEach((n, i) => (into.histogram[i]! += n));
}

export interface RequestSample {
  /** Padrão da rota (`/api/v1/admin/users/:id`), nunca o endereço com ids reais. */
  route: string;
  status: number;
  durationMs: number;
  at: number;
}

export interface PerformancePoint {
  start: number;
  requests: number;
  errors5xx: number;
  errors4xx: number;
  p50: number;
  p95: number;
  rssMb: number;
}

export interface RouteStats {
  route: string;
  requests: number;
  errors5xx: number;
  errors4xx: number;
  p50: number;
  p95: number;
}

export interface PerformanceSnapshot {
  points: PerformancePoint[];
  totals: {
    requests: number;
    errors5xx: number;
    errors4xx: number;
    p50: number;
    p95: number;
  };
  routes: RouteStats[];
}

export class RequestMetrics {
  private readonly buckets = new Map<number, Bucket>();

  private bucketAt(at: number): Bucket {
    const start = Math.floor(at / BUCKET_MS) * BUCKET_MS;
    let bucket = this.buckets.get(start);
    if (!bucket) {
      bucket = { ...cell(), start, rssBytes: 0, routes: new Map() };
      this.buckets.set(start, bucket);
      const oldest = start - (BUCKET_COUNT - 1) * BUCKET_MS;
      for (const key of this.buckets.keys()) {
        if (key < oldest) this.buckets.delete(key);
      }
    }
    return bucket;
  }

  record(sample: RequestSample): void {
    const bucket = this.bucketAt(sample.at);
    const route = bucket.routes.get(sample.route) ?? cell();
    bucket.routes.set(sample.route, route);
    const bin = binOf(sample.durationMs);
    for (const target of [bucket, route]) {
      target.requests += 1;
      target.histogram[bin]! += 1;
      if (sample.status >= 500) target.errors5xx += 1;
      else if (sample.status >= 400) target.errors4xx += 1;
    }
  }

  sampleMemory(at: number, rssBytes: number): void {
    const bucket = this.bucketAt(at);
    bucket.rssBytes = Math.max(bucket.rssBytes, rssBytes);
  }

  snapshot(now: number): PerformanceSnapshot {
    const last = Math.floor(now / BUCKET_MS) * BUCKET_MS;
    const points: PerformancePoint[] = [];
    const total = cell();
    const routes = new Map<string, RouteCell>();
    for (let i = BUCKET_COUNT - 1; i >= 0; i--) {
      const start = last - i * BUCKET_MS;
      const bucket = this.buckets.get(start);
      points.push({
        start,
        requests: bucket?.requests ?? 0,
        errors5xx: bucket?.errors5xx ?? 0,
        errors4xx: bucket?.errors4xx ?? 0,
        p50: bucket ? percentile(bucket.histogram, 0.5) : 0,
        p95: bucket ? percentile(bucket.histogram, 0.95) : 0,
        rssMb: bucket ? Math.round(bucket.rssBytes / 1_048_576) : 0,
      });
      if (!bucket) continue;
      merge(total, bucket);
      for (const [name, stats] of bucket.routes) {
        const into = routes.get(name) ?? cell();
        routes.set(name, into);
        merge(into, stats);
      }
    }
    return {
      points,
      totals: {
        requests: total.requests,
        errors5xx: total.errors5xx,
        errors4xx: total.errors4xx,
        p50: percentile(total.histogram, 0.5),
        p95: percentile(total.histogram, 0.95),
      },
      routes: [...routes].map(([route, stats]) => ({
        route,
        requests: stats.requests,
        errors5xx: stats.errors5xx,
        errors4xx: stats.errors4xx,
        p50: percentile(stats.histogram, 0.5),
        p95: percentile(stats.histogram, 0.95),
      })),
    };
  }
}

export type Level = 'ok' | 'instavel' | 'critico';

/** Estado por limiares: a partir de `warn` é atenção, a partir de `critical` é crítico. */
export function levelByThreshold(
  value: number,
  warn: number,
  critical: number,
): Level {
  if (value >= critical) return 'critico';
  return value >= warn ? 'instavel' : 'ok';
}

export const ERROR_RATE_THRESHOLDS = { warn: 1, critical: 5 } as const; // %
export const P95_THRESHOLDS = { warn: 800, critical: 2_000 } as const; // ms
export const MEMORY_THRESHOLDS = { warn: 75, critical: 90 } as const; // % do limite
export const DB_LATENCY_THRESHOLDS = { warn: 100, critical: 500 } as const; // ms

/** Taxa de erro de servidor (5xx) em %, com uma casa. Sem tráfego, 0. */
export function errorRatePct(requests: number, errors5xx: number): number {
  return requests > 0 ? Math.round((errors5xx / requests) * 1000) / 10 : 0;
}
