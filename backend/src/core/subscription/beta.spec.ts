import { describe, expect, it } from 'vitest';
import {
  BETA_ENROLLMENT_DEADLINE,
  BETA_PLAN,
  betaExpiresAt,
  canEnrollInBeta,
  effectivePlan,
  isBetaActive,
  type BetaEnrollment,
} from './beta.js';

const at = (iso: string) => new Date(iso);
const enrollment = (enrolled: string): BetaEnrollment => ({
  enrolledAt: at(enrolled),
  expiresAt: betaExpiresAt(at(enrolled)),
  plan: 'apex',
});

describe('canEnrollInBeta', () => {
  it('entra quem faz login até o fim de 14/01/2027 em São Paulo', () => {
    expect(
      canEnrollInBeta({
        now: at('2026-10-24T12:00:00Z'),
        alreadyEnrolled: false,
      }),
    ).toBe(true);
    // 14/01/2027 23:59:59 em São Paulo
    expect(
      canEnrollInBeta({
        now: at('2027-01-15T02:59:59Z'),
        alreadyEnrolled: false,
      }),
    ).toBe(true);
  });

  it('a partir de 15/01/2027 00:00 em São Paulo ninguém novo entra', () => {
    expect(BETA_ENROLLMENT_DEADLINE.toISOString()).toBe(
      '2027-01-15T03:00:00.000Z',
    );
    expect(
      canEnrollInBeta({
        now: at('2027-01-15T03:00:00Z'),
        alreadyEnrolled: false,
      }),
    ).toBe(false);
    expect(
      canEnrollInBeta({
        now: at('2027-03-01T00:00:00Z'),
        alreadyEnrolled: false,
      }),
    ).toBe(false);
  });

  it('só uma entrada por conta', () => {
    expect(
      canEnrollInBeta({
        now: at('2026-10-24T12:00:00Z'),
        alreadyEnrolled: true,
      }),
    ).toBe(false);
  });
});

describe('betaExpiresAt', () => {
  it('soma 90 dias corridos', () => {
    expect(betaExpiresAt(at('2026-10-24T12:00:00Z')).toISOString()).toBe(
      '2027-01-22T12:00:00.000Z',
    );
    expect(betaExpiresAt(at('2027-01-14T20:00:00Z')).toISOString()).toBe(
      '2027-04-14T20:00:00.000Z',
    );
  });

  it('atravessa virada de mês e ano bissexto', () => {
    expect(betaExpiresAt(at('2026-08-31T10:00:00Z')).toISOString()).toBe(
      '2026-11-29T10:00:00.000Z',
    );
    expect(betaExpiresAt(at('2027-12-31T10:00:00Z')).toISOString()).toBe(
      '2028-03-30T10:00:00.000Z',
    );
  });
});

describe('effectivePlan', () => {
  const beta = enrollment('2026-10-24T12:00:00Z');

  it('durante o beta, quem é Gratuito ou Pro usa o Apex', () => {
    const now = at('2026-12-01T00:00:00Z');
    expect(isBetaActive(beta, now)).toBe(true);
    expect(effectivePlan('free', beta, now)).toBe('apex');
    expect(effectivePlan('pro', beta, now)).toBe('apex');
    expect(effectivePlan('apex', beta, now)).toBe('apex');
  });

  it('o beta vence exatamente no fim dos 90 dias e o plano pago volta a valer', () => {
    expect(effectivePlan('free', beta, at('2027-01-22T11:59:59Z'))).toBe(
      'apex',
    );
    expect(effectivePlan('free', beta, at('2027-01-22T12:00:00Z'))).toBe(
      'free',
    );
    expect(effectivePlan('pro', beta, at('2027-05-01T00:00:00Z'))).toBe('pro');
  });

  it('sem beta vale o plano pago', () => {
    expect(effectivePlan('pro', null, at('2026-12-01T00:00:00Z'))).toBe('pro');
  });
});

describe('plano do beta', () => {
  it('novas entradas recebem o Pro; quem já entrou mantém o plano gravado', () => {
    expect(BETA_PLAN).toBe('pro');
    const old = enrollment('2026-10-24T12:00:00Z');
    expect(old.plan).toBe('apex');
    expect(effectivePlan('free', old, at('2026-11-01T00:00:00Z'))).toBe('apex');
  });
});
