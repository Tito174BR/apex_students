import { describe, expect, it } from 'vitest';
import { AgentIdentityTokenService } from './agent-identity-token.service.js';

const config = {
  ragBaseUrl: 'http://127.0.0.1:8091',
  ragInternalToken: 'internal',
  identitySecret: '01234567890123456789012345678901',
  identityIssuer: 'backend',
  identityAudience: 'rag',
  identityTtlSeconds: 60,
  timeoutMs: 1000,
};
describe('AgentIdentityTokenService', () => {
  it('signs scoped, short-lived server identity claims', () => {
    const service = new AgentIdentityTokenService(config);
    const identity = {
      userId: '00000000-0000-4000-8000-000000000001',
      organizationId: '00000000-0000-4000-8000-000000000002',
      role: 'MEMBER' as const,
      sessionId: '00000000-0000-4000-8000-000000000003',
    };
    expect(service.verify(service.sign(identity))).toEqual(identity);
  });
  it('rejects a token signed for another audience', () => {
    const token = new AgentIdentityTokenService(config).sign({
      userId: 'u',
      organizationId: 'o',
      role: 'OWNER',
      sessionId: 's',
    });
    expect(() =>
      new AgentIdentityTokenService({
        ...config,
        identityAudience: 'other',
      }).verify(token),
    ).toThrow();
  });
});
