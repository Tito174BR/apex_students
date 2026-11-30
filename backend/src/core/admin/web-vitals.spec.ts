import { describe, expect, it } from 'vitest';
import {
  validateWebVitals,
  WEB_VITAL_MAX_SAMPLES,
  WebVitalsMetrics,
} from './web-vitals.js';

describe('validateWebVitals', () => {
  it('aceita uma medição ou a lista das três', () => {
    expect(validateWebVitals({ name: 'LCP', value: 1800 })).toEqual([
      { name: 'LCP', value: 1800 },
    ]);
    expect(
      validateWebVitals([
        { name: 'LCP', value: 1 },
        { name: 'INP', value: 2 },
        { name: 'CLS', value: 0.05 },
      ]),
    ).toHaveLength(3);
  });

  it('recusa métrica desconhecida, valor inválido ou lote grande', () => {
    for (const bad of [
      { name: 'FID', value: 1 },
      { name: 'LCP', value: -1 },
      { name: 'CLS', value: 99 },
      { name: 'INP', value: 'x' },
      { name: 'LCP', value: Number.NaN },
      [],
      Array.from({ length: 4 }, () => ({ name: 'LCP', value: 1 })),
      null,
    ])
      expect(() => validateWebVitals(bad)).toThrow();
  });
});

describe('WebVitalsMetrics', () => {
  const now = Date.parse('2026-11-17T12:00:00Z');

  it('p75 das últimas 24 h, ignorando o que é mais velho', () => {
    const metrics = new WebVitalsMetrics();
    for (const value of [100, 200, 300, 400])
      metrics.record({ name: 'INP', value }, now);
    metrics.record({ name: 'INP', value: 9_000 }, now - 25 * 60 * 60_000);
    expect(metrics.p75('INP', now)).toEqual({ value: 300, count: 4 });
    expect(metrics.p75('LCP', now)).toBeNull();
  });

  it('guarda no máximo o teto de amostras por métrica', () => {
    const metrics = new WebVitalsMetrics();
    for (let i = 0; i < WEB_VITAL_MAX_SAMPLES + 10; i++)
      metrics.record({ name: 'CLS', value: 0.01 }, now);
    expect(metrics.p75('CLS', now)?.count).toBe(WEB_VITAL_MAX_SAMPLES);
  });
});
