import { describe, expect, it } from 'vitest';
import { isUuid } from './uuid.js';

describe('isUuid', () => {
  it('aceita UUIDv4 e UUIDv7 com variante RFC', () => {
    expect(isUuid('41b779b6-81f1-4d8b-b15c-7c654d9ae94f')).toBe(true);
    expect(isUuid('019a3e86-6b40-7c3d-8a31-25b1df6a5e01')).toBe(true);
  });

  it('recusa texto, versão inválida e variante inválida', () => {
    expect(isUuid('not-a-uuid')).toBe(false);
    expect(isUuid('019a3e86-6b40-0c3d-8a31-25b1df6a5e01')).toBe(false);
    expect(isUuid('019a3e86-6b40-7c3d-1a31-25b1df6a5e01')).toBe(false);
  });
});
