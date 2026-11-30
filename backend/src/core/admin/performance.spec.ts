import { describe, expect, it } from 'vitest';
import {
  BUCKET_COUNT,
  BUCKET_MS,
  RequestMetrics,
  errorRatePct,
  levelByThreshold,
  percentile,
} from './performance.js';

const T0 = Date.UTC(2026, 10, 2, 12, 0, 0);
const sample = (
  over: Partial<Parameters<RequestMetrics['record']>[0]> = {},
) => ({
  route: '/api/v1/x',
  status: 200,
  durationMs: 30,
  at: T0,
  ...over,
});

describe('percentil por histograma', () => {
  it('sem amostras é zero', () => {
    expect(percentile([0, 0, 0], 0.95)).toBe(0);
  });

  it('usa o limite superior da faixa onde o percentil cai', () => {
    const m = new RequestMetrics();
    for (let i = 0; i < 95; i++) m.record(sample({ durationMs: 20 })); // faixa até 25
    for (let i = 0; i < 5; i++) m.record(sample({ durationMs: 900 })); // faixa até 1000
    const { totals } = m.snapshot(T0);
    expect(totals.p50).toBe(25);
    expect(totals.p95).toBe(25);
    m.record(sample({ durationMs: 900 }));
    expect(m.snapshot(T0).totals.p95).toBe(1_000);
  });

  it('acima do maior limite estima o dobro dele', () => {
    const m = new RequestMetrics();
    m.record(sample({ durationMs: 60_000 }));
    expect(m.snapshot(T0).totals.p95).toBe(20_000);
  });
});

describe('RequestMetrics', () => {
  it('conta requisições e separa erros 4xx de 5xx', () => {
    const m = new RequestMetrics();
    m.record(sample());
    m.record(sample({ status: 404 }));
    m.record(sample({ status: 500 }));
    m.record(sample({ status: 503 }));
    expect(m.snapshot(T0).totals).toMatchObject({
      requests: 4,
      errors4xx: 1,
      errors5xx: 2,
    });
  });

  it('a série tem 288 janelas de 5 min e a última guarda o que acabou de acontecer', () => {
    const m = new RequestMetrics();
    m.record(sample({ at: T0 + 10_000 }));
    const { points } = m.snapshot(T0 + 20_000);
    expect(points).toHaveLength(BUCKET_COUNT);
    expect(points[BUCKET_COUNT - 1]?.requests).toBe(1);
    expect(points[BUCKET_COUNT - 2]?.requests).toBe(0);
    expect(
      points[BUCKET_COUNT - 1]!.start - points[BUCKET_COUNT - 2]!.start,
    ).toBe(BUCKET_MS);
  });

  it('descarta o que passou de 24 h', () => {
    const m = new RequestMetrics();
    m.record(sample({ at: T0 }));
    const later = T0 + 25 * 3_600_000;
    m.record(sample({ at: later }));
    expect(m.snapshot(later).totals.requests).toBe(1);
  });

  it('agrupa por rota e informa o p95 de cada uma', () => {
    const m = new RequestMetrics();
    m.record(sample({ route: '/a', durationMs: 5 }));
    m.record(sample({ route: '/a', durationMs: 5, at: T0 + BUCKET_MS }));
    m.record(sample({ route: '/b', durationMs: 4_000, status: 500 }));
    const routes = Object.fromEntries(
      m.snapshot(T0 + BUCKET_MS).routes.map((r) => [r.route, r]),
    );
    expect(routes['/a']).toMatchObject({ requests: 2, p95: 10, errors5xx: 0 });
    expect(routes['/b']).toMatchObject({
      requests: 1,
      p95: 5_000,
      errors5xx: 1,
    });
  });

  it('guarda a maior memória da janela, em MB', () => {
    const m = new RequestMetrics();
    m.sampleMemory(T0, 200 * 1_048_576);
    m.sampleMemory(T0 + 1_000, 300 * 1_048_576);
    m.sampleMemory(T0 + 2_000, 250 * 1_048_576);
    expect(m.snapshot(T0).points.at(-1)?.rssMb).toBe(300);
  });
});

describe('estado por limiares', () => {
  it('limiares de atenção e crítico', () => {
    expect(levelByThreshold(0.9, 1, 5)).toBe('ok');
    expect(levelByThreshold(1, 1, 5)).toBe('instavel');
    expect(levelByThreshold(5, 1, 5)).toBe('critico');
  });

  it('taxa de erro: sem tráfego é zero e arredonda a uma casa', () => {
    expect(errorRatePct(0, 0)).toBe(0);
    expect(errorRatePct(1_000, 13)).toBe(1.3);
  });
});
