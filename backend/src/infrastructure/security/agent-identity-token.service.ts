import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { OrganizationRole } from '../../core/organization/organization-policy.js';
import type { AgentConfig } from '../../platform/config/agent-config.js';

export interface AgentIdentity {
  userId: string;
  organizationId: string;
  role: OrganizationRole;
  sessionId: string;
}

export class AgentIdentityTokenService {
  constructor(private readonly config: AgentConfig) {}
  sign(identity: AgentIdentity): string {
    return jwt.sign(
      {
        type: 'agent-identity',
        org: identity.organizationId,
        role: identity.role,
        sid: identity.sessionId,
      },
      this.config.identitySecret,
      {
        algorithm: 'HS256',
        subject: identity.userId,
        jwtid: randomUUID(),
        issuer: this.config.identityIssuer,
        audience: this.config.identityAudience,
        expiresIn: this.config.identityTtlSeconds,
      },
    );
  }
  verify(token: string): AgentIdentity {
    const value = jwt.verify(token, this.config.identitySecret, {
      algorithms: ['HS256'],
      issuer: this.config.identityIssuer,
      audience: this.config.identityAudience,
    });
    if (
      typeof value === 'string' ||
      value.type !== 'agent-identity' ||
      typeof value.sub !== 'string' ||
      typeof value.org !== 'string' ||
      typeof value.sid !== 'string' ||
      !['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'].includes(String(value.role))
    )
      throw new Error('invalid agent identity');
    return {
      userId: value.sub,
      organizationId: value.org,
      role: value.role as OrganizationRole,
      sessionId: value.sid,
    };
  }
}
