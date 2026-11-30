import { describe, expect, it } from 'vitest';
import { normalizeProgress, retryDelayMs, safeJobError } from './job-policy.js';

describe('job policy', () => {
  it('uses capped exponential backoff', () => {
    expect([1, 2, 3, 9].map((attempt) => retryDelayMs(attempt))).toEqual([
      2_000, 4_000, 8_000, 60_000,
    ]);
  });

  it('normalizes progress and log-safe errors', () => {
    expect(normalizeProgress(101.4)).toBe(100);
    expect(normalizeProgress(-1)).toBe(0);
    expect(safeJobError(new Error('bad\nsecret-free message'))).toBe(
      'bad secret-free message',
    );
  });
});
