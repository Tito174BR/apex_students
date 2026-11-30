import { JwtTokenService } from './jwt-token.service.js';

describe('JwtTokenService', () => {
  const service = new JwtTokenService({
    secret: 'test-secret-with-at-least-thirty-two-bytes',
    issuer: 'test-issuer',
    audience: 'test-audience',
    accessTokenTtlSeconds: 900,
    googleOnboardingTtlSeconds: 600,
    realtimeTicketTtlSeconds: 30,
  });

  it('amarra o access token ao usuário e à sessão', () => {
    const claims = {
      sub: 'b3fe2342-8a38-4ac4-ae98-72ece29f5c15',
      sid: '2db71ae2-b88c-4864-809b-54c09fb9d36b',
      email: 'ana@example.com',
      role: 'STUDENT',
    };

    expect(service.verifyAccessToken(service.signAccessToken(claims))).toEqual(
      claims,
    );
  });

  it('gera refresh opaco e persiste apenas um hash estável', () => {
    const token = service.createOpaqueToken();

    expect(token).not.toContain('=');
    expect(service.hashOpaqueToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(service.hashOpaqueToken(token)).toBe(service.hashOpaqueToken(token));
  });

  it('emite ticket curto e específico para realtime', () => {
    const claims = {
      sub: 'b3fe2342-8a38-4ac4-ae98-72ece29f5c15',
      sid: '2db71ae2-b88c-4864-809b-54c09fb9d36b',
      role: 'STUDENT',
    };
    expect(
      service.verifyRealtimeTicket(service.signRealtimeTicket(claims)),
    ).toEqual(claims);
  });
});
