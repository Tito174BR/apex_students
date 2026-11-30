import argon2 from 'argon2';
import { scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { PasswordHasher } from '../../core/ports/password-hasher.js';

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: string,
  keylen: number,
) => Promise<Buffer>;

export class Argon2PasswordHasher implements PasswordHasher {
  hash(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
    });
  }

  verify(hash: string, password: string): Promise<boolean> {
    if (hash.startsWith('scrypt$')) return verifyLegacyScrypt(hash, password);
    return argon2.verify(hash, password);
  }
}

/** Contas da primeira versão: scrypt$<sal hex>$<chave hex>, com o sal em texto como salt. */
async function verifyLegacyScrypt(
  hash: string,
  password: string,
): Promise<boolean> {
  const [, salt, expectedHex] = hash.split('$');
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  if (expected.length === 0) return false;
  const actual = await scryptAsync(password, salt, expected.length);
  return timingSafeEqual(expected, actual);
}
