import { describe, expect, it } from 'vitest';
import { readTrustProxy } from './configure-app.js';

describe('readTrustProxy', () => {
  it('aceita none ou número exato de saltos', () => {
    expect(readTrustProxy('none')).toBeUndefined();
    expect(readTrustProxy('1')).toBe(1);
    expect(readTrustProxy(' 2 ')).toBe(2);
  });

  it('recusa true, zero e valores ambíguos', () => {
    for (const value of ['true', 'false', '0', '-1', 'proxy']) {
      expect(() => readTrustProxy(value), value).toThrow('TRUST_PROXY');
    }
  });
});
