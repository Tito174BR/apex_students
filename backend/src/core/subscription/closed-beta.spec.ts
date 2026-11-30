import { describe, expect, it } from 'vitest';
import {
  CLOSED_BETA_PLAN,
  closedBetaLocksOut,
  isClosedBetaMember,
  planWithClosedBeta,
  registrationInviteProven,
} from './closed-beta.js';

describe('closed beta', () => {
  it('só participa com convite aberto e e-mail verificado', () => {
    expect(isClosedBetaMember({ emailVerified: true, openInvite: true })).toBe(
      true,
    );
    expect(isClosedBetaMember({ emailVerified: false, openInvite: true })).toBe(
      false,
    );
    expect(isClosedBetaMember({ emailVerified: true, openInvite: false })).toBe(
      false,
    );
  });

  it('dá o plano do grupo (Pro) enquanto participa, nunca rebaixa e devolve o plano ao encerrar', () => {
    expect(CLOSED_BETA_PLAN).toBe('pro');
    expect(planWithClosedBeta('free', true)).toBe('pro');
    expect(planWithClosedBeta('pro', true)).toBe('pro');
    expect(planWithClosedBeta('apex', true)).toBe('apex');
    expect(planWithClosedBeta('free', false)).toBe('free');
  });

  it('portão ligado barra quem não tem convite; equipe e convidados entram (BR-BETA-006)', () => {
    const base = {
      gateEnabled: true,
      openInvite: false,
      role: 'STUDENT' as const,
      panelAreas: [],
    };
    expect(closedBetaLocksOut(base)).toBe(true);
    expect(closedBetaLocksOut({ ...base, gateEnabled: false })).toBe(false);
    expect(closedBetaLocksOut({ ...base, openInvite: true })).toBe(false);
    expect(closedBetaLocksOut({ ...base, role: 'ADMIN' })).toBe(false);
    expect(closedBetaLocksOut({ ...base, role: 'REVIEWER' })).toBe(false);
    expect(closedBetaLocksOut({ ...base, role: 'EDUCATOR' })).toBe(true);
    expect(closedBetaLocksOut({ ...base, panelAreas: ['support'] })).toBe(
      false,
    );
  });

  it('no cadastro, convite só vale com o token do link ou o Google no mesmo e-mail (BR-BETA-006)', () => {
    const proven = (
      openInvite: boolean,
      inviteTokenMatches: boolean,
      googleVerified: boolean,
    ) =>
      registrationInviteProven({
        openInvite,
        inviteTokenMatches,
        googleVerified,
      });
    expect(proven(true, false, false)).toBe(false);
    expect(proven(true, true, false)).toBe(true);
    expect(proven(true, false, true)).toBe(true);
    expect(proven(false, false, true)).toBe(false);
  });
});
