import { describe, expect, it } from 'vitest';
import { RequestMetrics } from './performance.js';
import {
  ANALYTICS_KINDS,
  KINDS_BY_SCOPE,
  clockLabel,
  fillHours,
  isMetricKind,
  metricSeries,
  validateScope,
  dayLabel,
  fillDaily,
  lastDays,
  saoPauloDate,
  validateAnalyticsKind,
  validatePeriodDays,
} from './analytics.js';

describe('análises do painel', () => {
  it('valida a análise pedida', () => {
    expect(validateAnalyticsKind('signups')).toBe('signups');
    expect(() => validateAnalyticsKind('drop table')).toThrow('desconhecida');
  });

  it('só aceita 7, 30 ou 90 dias; o resto vira 30', () => {
    expect(validatePeriodDays('7')).toBe(7);
    expect(validatePeriodDays(90)).toBe(90);
    expect(validatePeriodDays(15)).toBe(30);
    expect(validatePeriodDays(undefined)).toBe(30);
    expect(validatePeriodDays('abc')).toBe(30);
  });

  it('usa a data de São Paulo, que vira o dia às 03:00 UTC', () => {
    expect(saoPauloDate(new Date('2026-10-26T02:59:00Z'))).toBe('2026-10-25');
    expect(saoPauloDate(new Date('2026-10-26T03:00:00Z'))).toBe('2026-10-26');
  });

  it('lista os dias do mais antigo ao de hoje, atravessando o mês', () => {
    expect(lastDays(new Date('2026-11-02T12:00:00Z'), 4)).toEqual([
      '2026-10-30',
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
    ]);
    expect(dayLabel('2026-11-02')).toBe('02/11');
  });

  it('preenche com zero os dias sem registro e ignora dias fora do período', () => {
    const filled = fillDaily(
      [
        { day: '2026-11-01', value: 5 },
        { day: '2026-11-02', value: 2 },
        { day: '2026-01-01', value: 99 },
      ],
      new Date('2026-11-02T12:00:00Z'),
      3,
    );
    expect(filled.categories).toEqual(['31/10', '01/11', '02/11']);
    expect(filled.data).toEqual([0, 5, 2]);
  });

  it('o painel padrão é o geral e painéis desconhecidos são recusados', () => {
    expect(validateScope(undefined)).toBe('general');
    expect(validateScope('support')).toBe('support');
    expect(() => validateScope('x')).toThrow('desconhecido');
  });

  it('cada análise pertence a um só painel', () => {
    expect(new Set(ANALYTICS_KINDS).size).toBe(ANALYTICS_KINDS.length);
    expect(KINDS_BY_SCOPE.general.length).toBeGreaterThanOrEqual(8);
    expect(isMetricKind('perf-latency')).toBe(true);
    expect(isMetricKind('signups')).toBe(false);
  });

  it('preenche as 24 horas do dia', () => {
    const filled = fillHours([{ hour: 3, value: 7 }]);
    expect(filled.categories[0]).toBe('00h');
    expect(filled.categories[23]).toBe('23h');
    expect(filled.data[3]).toBe(7);
    expect(filled.data.reduce((a, b) => a + b, 0)).toBe(7);
  });

  it('o relógio das séries de desempenho usa o horário de São Paulo', () => {
    expect(clockLabel(Date.UTC(2026, 10, 2, 15, 5))).toBe('12:05');
  });

  it('séries de desempenho: requisições, latência e memória', () => {
    const now = new Date('2026-11-02T12:00:00Z');
    const m = new RequestMetrics();
    m.record({
      route: 'GET /a',
      status: 500,
      durationMs: 40,
      at: now.getTime(),
    });
    m.sampleMemory(now.getTime(), 512 * 1_048_576);
    const snapshot = m.snapshot(now.getTime());
    const requests = metricSeries('perf-requests', snapshot, now);
    expect(requests.series.map((s) => [s.name, s.data.at(-1)])).toEqual([
      ['Requisições', 1],
      ['Erros 5xx', 1],
    ]);
    expect(
      metricSeries('perf-latency', snapshot, now).series[1]?.data.at(-1),
    ).toBe(50);
    expect(metricSeries('perf-memory', snapshot, now)).toMatchObject({
      unit: 'mb',
    });
    expect(
      metricSeries('perf-memory', snapshot, now).series[0]?.data.at(-1),
    ).toBe(512);
  });
});
