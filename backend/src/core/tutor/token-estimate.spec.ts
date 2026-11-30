import { describe, expect, it } from 'vitest';
import { estimateTokens } from './token-estimate.js';

describe('estimateTokens', () => {
  it('estima cerca de 1 token a cada 3 caracteres, somando os textos', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abc')).toBe(1);
    expect(estimateTokens('abcd')).toBe(2);
    expect(estimateTokens('a'.repeat(300), 'b'.repeat(300))).toBe(200);
  });

  it('nunca devolve zero para texto não vazio', () => {
    expect(estimateTokens('oi')).toBeGreaterThan(0);
  });
});
