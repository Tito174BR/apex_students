import { describe, expect, it } from 'vitest';
import {
  base32Decode,
  base32Encode,
  canSendEmailCode,
  LOCKOUT_THRESHOLD,
  lockUntil,
  loginMethods,
  newRecoveryCodes,
  normalizeRecoveryCode,
  otpauthUri,
  sessionAccess,
  totpCode,
  verifyTotp,
} from './mfa.js';

// RFC 6238, apêndice B: segredo ASCII "12345678901234567890", SHA-1, 8 dígitos (aqui os 6 finais).
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('TOTP', () => {
  it('bate com os vetores da RFC 6238', () => {
    expect(totpCode(RFC_SECRET, Math.floor(59 / 30))).toBe('287082');
    expect(totpCode(RFC_SECRET, Math.floor(1111111109 / 30))).toBe('081804');
    expect(totpCode(RFC_SECRET, Math.floor(2000000000 / 30))).toBe('279037');
  });

  it('aceita um passo de folga e recusa reuso do mesmo passo', () => {
    const now = 1111111109_000;
    const step = Math.floor(now / 30_000);
    const previous = totpCode(RFC_SECRET, step - 1);
    expect(verifyTotp(RFC_SECRET, previous, now, null)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, previous, now, step - 1)).toBeNull();
    expect(
      verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 2), now, null),
    ).toBeNull();
    expect(verifyTotp(RFC_SECRET, 'abc123', now, null)).toBeNull();
  });

  it('base32 ida e volta e URI do autenticador', () => {
    const bytes = Buffer.from([0, 1, 2, 250, 255, 7, 9]);
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
    expect(
      otpauthUri({ secret: 'ABC', account: 'a@b.c', issuer: 'Apex Student' }),
    ).toBe(
      'otpauth://totp/Apex%20Student%3Aa%40b.c?secret=ABC&issuer=Apex+Student&algorithm=SHA1&digits=6&period=30',
    );
  });
});

describe('política de MFA', () => {
  it('e-mail vale para equipe e aluno; sem fator forte não há método', () => {
    expect(
      loginMethods({
        hasPasskey: true,
        passkeyHere: true,
        hasTotp: false,
        recoveryCodesLeft: 3,
      }),
    ).toEqual(['passkey', 'email', 'recovery']);
    expect(
      loginMethods({
        hasPasskey: false,
        passkeyHere: false,
        hasTotp: true,
        recoveryCodesLeft: 0,
      }),
    ).toEqual(['totp', 'email']);
    expect(
      loginMethods({
        hasPasskey: false,
        passkeyHere: false,
        hasTotp: false,
        recoveryCodesLeft: 0,
      }),
    ).toEqual([]);
  });

  it('passkey de outro domínio (ex.: localhost no mesmo banco) não é oferecida, mas a conta segue com fator', () => {
    expect(
      loginMethods({
        hasPasskey: true,
        passkeyHere: false,
        hasTotp: false,
        recoveryCodesLeft: 2,
      }),
    ).toEqual(['email', 'recovery']);
  });

  it('sessão sem segundo fator: só quem ativou o MFA precisa entrar de novo, equipe ou aluno', () => {
    const base = { sessionMfaVerified: false };
    expect(sessionAccess({ ...base, mfaEnabled: false })).toBe('FULL');
    expect(sessionAccess({ ...base, mfaEnabled: true })).toBe('REAUTH');
    expect(sessionAccess({ mfaEnabled: true, sessionMfaVerified: true })).toBe(
      'FULL',
    );
  });

  it('trava na décima falha', () => {
    const now = new Date('2026-11-16T12:00:00Z');
    expect(lockUntil(LOCKOUT_THRESHOLD - 1, now)).toBeNull();
    expect(lockUntil(LOCKOUT_THRESHOLD, now)?.toISOString()).toBe(
      '2026-11-16T12:15:00.000Z',
    );
  });

  it('código por e-mail respeita espera e limite por desafio', () => {
    const now = new Date('2026-11-16T12:00:00Z');
    expect(canSendEmailCode({ lastSentAt: null, sentCount: 0, now })).toBe(
      true,
    );
    expect(
      canSendEmailCode({
        lastSentAt: new Date(now.getTime() - 30_000),
        sentCount: 1,
        now,
      }),
    ).toBe(false);
    expect(
      canSendEmailCode({
        lastSentAt: new Date(now.getTime() - 61_000),
        sentCount: 3,
        now,
      }),
    ).toBe(false);
  });
});

describe('códigos de recuperação', () => {
  it('gera 10 únicos e normaliza o que o aluno digita', () => {
    const codes = newRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(normalizeRecoveryCode(code)).toBe(code);
    expect(normalizeRecoveryCode(' abcd 2345 ')).toBe('ABCD-2345');
    expect(normalizeRecoveryCode('ABCD-1890')).toBeNull();
  });
});
