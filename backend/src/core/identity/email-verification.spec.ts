import { describe, expect, it } from 'vitest';
import {
  RESEND_COOLDOWN_SECONDS,
  RESEND_MAX_PER_DAY,
  VERIFICATION_TTL_MS,
  canUseVerifiedFeatures,
  decideResend,
} from './email-verification.js';

const now = new Date('2026-10-24T12:00:00Z');
const secondsAgo = (s: number) => new Date(now.getTime() - s * 1000);

describe('canUseVerifiedFeatures', () => {
  it('sem verificação ligada, todo mundo usa', () => {
    expect(
      canUseVerifiedFeatures({ required: false, emailVerifiedAt: null }),
    ).toBe(true);
  });

  it('com verificação ligada, só quem confirmou o e-mail usa', () => {
    expect(
      canUseVerifiedFeatures({ required: true, emailVerifiedAt: null }),
    ).toBe(false);
    expect(
      canUseVerifiedFeatures({
        required: true,
        emailVerifiedAt: '2026-10-24T10:00:00Z',
      }),
    ).toBe(true);
  });
});

describe('decideResend', () => {
  const base = { emailVerifiedAt: null, lastSentAt: null, sentLast24h: 0, now };

  it('o link vale 24 horas e o reenvio espera 60 segundos', () => {
    expect(VERIFICATION_TTL_MS).toBe(86_400_000);
    expect(RESEND_COOLDOWN_SECONDS).toBe(60);
  });

  it('permite o primeiro envio', () => {
    expect(decideResend(base)).toEqual({ ok: true });
  });

  it('não reenvia para e-mail já confirmado', () => {
    expect(
      decideResend({ ...base, emailVerifiedAt: '2026-10-24T10:00:00Z' }),
    ).toEqual({
      ok: false,
      reason: 'ALREADY_VERIFIED',
    });
  });

  it('exige esperar o intervalo e informa quanto falta', () => {
    expect(decideResend({ ...base, lastSentAt: secondsAgo(20) })).toEqual({
      ok: false,
      reason: 'COOLDOWN',
      retryAfterSeconds: 40,
    });
    expect(decideResend({ ...base, lastSentAt: secondsAgo(60) })).toEqual({
      ok: true,
    });
  });

  it(`limita a ${RESEND_MAX_PER_DAY} e-mails por dia`, () => {
    expect(
      decideResend({ ...base, sentLast24h: RESEND_MAX_PER_DAY - 1 }),
    ).toEqual({ ok: true });
    expect(decideResend({ ...base, sentLast24h: RESEND_MAX_PER_DAY })).toEqual({
      ok: false,
      reason: 'DAILY_LIMIT',
    });
  });
});
