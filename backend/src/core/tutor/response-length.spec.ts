import { describe, expect, it } from 'vitest';
import {
  fitToLimit,
  lengthInstruction,
  outputTokensFor,
} from './response-length.js';

describe('fitToLimit', () => {
  it('mantém o texto que já cabe', () => {
    expect(fitToLimit('  Resposta curta.  ', 500)).toBe('Resposta curta.');
  });

  it('corta no fim da última frase que cabe', () => {
    const text =
      'Primeira frase completa aqui. Segunda frase também termina. Terceira passa do limite e vai longe.';
    const out = fitToLimit(text, 70);
    expect(out).toBe(
      'Primeira frase completa aqui. Segunda frase também termina.',
    );
    expect(out.length).toBeLessThanOrEqual(70);
  });

  it('sem frase completa, corta na palavra e põe reticências, sem passar do limite', () => {
    const out = fitToLimit('palavra '.repeat(100), 50);
    expect(out.length).toBeLessThanOrEqual(50);
    expect(out.endsWith('…')).toBe(true);
    expect(out).not.toMatch(/palav…$/);
  });

  it('nunca passa de 500, 1000 ou 2000 caracteres', () => {
    const long = 'Texto de exemplo para o tutor. '.repeat(200);
    for (const max of [500, 1_000, 2_000]) {
      expect(fitToLimit(long, max).length).toBeLessThanOrEqual(max);
    }
  });
});

describe('limites de saída', () => {
  it('reserva tokens proporcionais ao limite de caracteres', () => {
    expect(outputTokensFor(500)).toBeLessThan(outputTokensFor(1_000));
    expect(outputTokensFor(1_000)).toBeLessThan(outputTokensFor(2_000));
  });

  it('a instrução cita o limite do plano', () => {
    expect(lengthInstruction(500)).toContain('500 caracteres');
  });
});
