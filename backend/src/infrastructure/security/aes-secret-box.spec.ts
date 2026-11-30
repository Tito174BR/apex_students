import { describe, expect, it } from 'vitest';
import { AesSecretBox } from './aes-secret-box.js';

describe('AesSecretBox', () => {
  const box = new AesSecretBox('x'.repeat(32));

  it('abre o que selou e cada selo é diferente', () => {
    const a = box.seal('JBSWY3DPEHPK3PXP');
    expect(a).not.toContain('JBSWY3DPEHPK3PXP');
    expect(box.seal('JBSWY3DPEHPK3PXP')).not.toBe(a);
    expect(box.open(a)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('recusa selo adulterado ou de outra chave', () => {
    const sealed = box.seal('segredo');
    const parts = sealed.split('.');
    parts[3] = Buffer.from('outro').toString('base64url');
    expect(() => box.open(parts.join('.'))).toThrow();
    expect(() => new AesSecretBox('y'.repeat(32)).open(sealed)).toThrow();
  });

  it('exige chave longa', () => {
    expect(() => new AesSecretBox('curta')).toThrow(/32 bytes/);
  });
});
