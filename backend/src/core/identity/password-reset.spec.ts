import { describe, expect, it } from 'vitest';
import {
  PASSWORD_RESET_MAX_PER_DAY,
  PASSWORD_RESET_TTL_MS,
  canSendPasswordReset,
} from './password-reset.js';

const now = new Date('2026-11-09T12:00:00Z');

describe('canSendPasswordReset', () => {
  it('o link vale 1 hora', () => {
    expect(PASSWORD_RESET_TTL_MS).toBe(3_600_000);
  });

  it('primeiro pedido passa', () => {
    expect(
      canSendPasswordReset({ lastSentAt: null, sentLast24h: 0, now }),
    ).toBe(true);
  });

  it('respeita o intervalo de 60 segundos', () => {
    const at = (s: number) => new Date(now.getTime() - s * 1000);
    expect(
      canSendPasswordReset({ lastSentAt: at(59), sentLast24h: 1, now }),
    ).toBe(false);
    expect(
      canSendPasswordReset({ lastSentAt: at(60), sentLast24h: 1, now }),
    ).toBe(true);
  });

  it('bloqueia depois do limite diário', () => {
    expect(
      canSendPasswordReset({
        lastSentAt: new Date(now.getTime() - 3_600_000),
        sentLast24h: PASSWORD_RESET_MAX_PER_DAY,
        now,
      }),
    ).toBe(false);
  });
});
