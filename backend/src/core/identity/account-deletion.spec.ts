import { describe, expect, it } from 'vitest';
import {
  DELETE_CONFIRMATION_WORD,
  bannedEmailKey,
  canSelfDelete,
  isDeletionConfirmed,
  proofFor,
} from './account-deletion.js';

describe('proofFor', () => {
  it('conta com senha só vale com a senha, ignorando a palavra de confirmação', () => {
    expect(
      proofFor(true, { password: 'abc', confirmation: 'EXCLUIR' }),
    ).toEqual({
      kind: 'password',
      password: 'abc',
    });
  });

  it('conta do Google só vale com a palavra de confirmação, ignorando senha', () => {
    expect(
      proofFor(false, { password: 'abc', confirmation: 'EXCLUIR' }),
    ).toEqual({
      kind: 'confirmation',
      confirmation: 'EXCLUIR',
    });
  });
});

describe('isDeletionConfirmed', () => {
  it('aceita a palavra exata, com espaços nas pontas', () => {
    expect(DELETE_CONFIRMATION_WORD).toBe('EXCLUIR');
    expect(isDeletionConfirmed('EXCLUIR')).toBe(true);
    expect(isDeletionConfirmed('  EXCLUIR ')).toBe(true);
  });

  it('rejeita qualquer outra coisa', () => {
    for (const value of [
      'excluir',
      'Excluir',
      'EXCLUIRR',
      '',
      undefined,
      null,
      1,
      {},
    ]) {
      expect(isDeletionConfirmed(value)).toBe(false);
    }
  });
});

describe('canSelfDelete', () => {
  it('só estudantes se excluem sozinhos', () => {
    expect(canSelfDelete('STUDENT')).toBe(true);
    for (const role of ['EDUCATOR', 'REVIEWER', 'ADMIN', 'SERVICE']) {
      expect(canSelfDelete(role)).toBe(false);
    }
  });
});

describe('bannedEmailKey', () => {
  it('é estável, em minúsculas e não revela o e-mail', () => {
    const key = bannedEmailKey('Maria@Exemplo.com ');
    expect(key).toBe(bannedEmailKey('maria@exemplo.com'));
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(key).not.toContain('maria');
  });
});
