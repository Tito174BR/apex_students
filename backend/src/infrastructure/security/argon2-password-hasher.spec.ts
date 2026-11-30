import { randomBytes, scryptSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Argon2PasswordHasher } from './argon2-password-hasher.js';

// Mesmo formato que a primeira versão gravava em identity.users.password_hash.
function legacyScrypt(password: string): string {
  const salt = randomBytes(16).toString('hex');
  return `scrypt$${salt}$${scryptSync(password, salt, 64).toString('hex')}`;
}

describe('Argon2PasswordHasher', () => {
  const hasher = new Argon2PasswordHasher();

  it('gera argon2id e verifica', async () => {
    const hash = await hasher.hash('senha-forte-123');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await hasher.verify(hash, 'senha-forte-123')).toBe(true);
    expect(await hasher.verify(hash, 'outra')).toBe(false);
  });

  it('aceita o hash scrypt das contas da primeira versão', async () => {
    const hash = legacyScrypt('senha-antiga-1');
    expect(await hasher.verify(hash, 'senha-antiga-1')).toBe(true);
    expect(await hasher.verify(hash, 'senha-antiga-2')).toBe(false);
  });

  it('scrypt malformado não autentica', async () => {
    expect(await hasher.verify('scrypt$', 'x')).toBe(false);
    expect(await hasher.verify('scrypt$abc$', 'x')).toBe(false);
  });
});
