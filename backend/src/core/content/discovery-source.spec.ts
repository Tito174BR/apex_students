import { describe, expect, it } from 'vitest';
import { validateDiscoveryUrl } from './discovery-source.js';

describe('validateDiscoveryUrl', () => {
  it('normaliza URL pública https e remove fragmento', () => {
    expect(
      validateDiscoveryUrl(' https://example.com/edital.pdf#page=2 '),
    ).toEqual({
      url: 'https://example.com/edital.pdf',
    });
  });

  it.each([
    'http://example.com',
    'https://localhost/file',
    'https://127.0.0.1/file',
    'https://169.254.169.254/latest/meta-data',
    'https://192.168.1.2/file',
    'https://user:password@example.com/file',
    'https://example.com:8443/file',
  ])('bloqueia destino inseguro %s', (url) => {
    expect(() => validateDiscoveryUrl(url)).toThrow();
  });
});
