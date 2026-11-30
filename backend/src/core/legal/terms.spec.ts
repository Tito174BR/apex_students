import { describe, expect, it } from 'vitest';
import { nextTermsVersion, validateTermsInput } from './terms.js';

const body = `## Serviço\n\n${'Texto dos termos. '.repeat(20)}`.trim();

describe('validateTermsInput (BR-TERMS-001)', () => {
  it('aceita texto com seção e resumo, aparando espaços', () => {
    expect(
      validateTermsInput({
        body: `  ${body}  `,
        summary: ' Mudamos a cobrança. ',
      }),
    ).toEqual({ body, summary: 'Mudamos a cobrança.' });
  });

  it.each([
    [{ body: 'curto', summary: 'Mudamos a cobrança.' }, /texto dos termos/],
    [{ body: 'x'.repeat(300), summary: 'Mudamos a cobrança.' }, /seção/],
    [{ body, summary: 'curto' }, /o que mudou/],
    [
      { body: body + 'x'.repeat(60_000), summary: 'Mudamos a cobrança.' },
      /texto dos termos/,
    ],
    [null, /texto dos termos/],
  ])('recusa %#', (input, message) => {
    expect(() => validateTermsInput(input)).toThrow(message);
  });
});

describe('nextTermsVersion', () => {
  const day = new Date('2026-11-15T12:00:00Z');
  it('gera a versão do dia e conta as repetições', () => {
    expect(nextTermsVersion(day, [])).toBe('terms-2026-11-15');
    expect(nextTermsVersion(day, ['terms-2026-11-15'])).toBe(
      'terms-2026-11-15-2',
    );
    expect(
      nextTermsVersion(day, ['terms-2026-11-15', 'terms-2026-11-15-2']),
    ).toBe('terms-2026-11-15-3');
    expect(nextTermsVersion(day, ['2026-11-draft-4'])).toBe('terms-2026-11-15');
  });
});
