import jwt, { type JwtPayload } from 'jsonwebtoken';
import { createHash, randomBytes } from 'node:crypto';
import type {
  AccessTokenClaims,
  GoogleOnboardingClaims,
  RealtimeTicketClaims,
  TokenService,
} from '../../core/ports/token-service.js';

export interface JwtTokenConfig {
  secret: string;
  issuer: string;
  audience: string;
  accessTokenTtlSeconds: number;
  googleOnboardingTtlSeconds: number;
  realtimeTicketTtlSeconds: number;
}

export class JwtTokenService implements TokenService {
  constructor(private readonly config: JwtTokenConfig) {
    if (Buffer.byteLength(config.secret) < 32) {
      throw new Error('AUTH_JWT_SECRET must have at least 32 bytes');
    }
  }

  signAccessToken(claims: AccessTokenClaims): string {
    return jwt.sign(
      {
        sid: claims.sid,
        email: claims.email,
        role: claims.role,
        type: 'access',
      },
      this.config.secret,
      {
        algorithm: 'HS256',
        subject: claims.sub,
        issuer: this.config.issuer,
        audience: this.config.audience,
        expiresIn: this.config.accessTokenTtlSeconds,
      },
    );
  }

  verifyAccessToken(token: string): AccessTokenClaims {
    const payload = this.verify(token);
    if (
      payload.type !== 'access' ||
      typeof payload.sub !== 'string' ||
      typeof payload.sid !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.role !== 'string'
    ) {
      throw new Error('invalid access token claims');
    }
    return {
      sub: payload.sub,
      sid: payload.sid,
      email: payload.email,
      role: payload.role,
    };
  }

  signGoogleOnboardingToken(claims: GoogleOnboardingClaims): string {
    return jwt.sign(
      {
        type: 'google-onboarding',
        email: claims.email,
        ...(claims.name ? { name: claims.name } : {}),
      },
      this.config.secret,
      {
        algorithm: 'HS256',
        subject: claims.subject,
        issuer: this.config.issuer,
        audience: this.config.audience,
        expiresIn: this.config.googleOnboardingTtlSeconds,
      },
    );
  }

  verifyGoogleOnboardingToken(token: string): GoogleOnboardingClaims {
    const payload = this.verify(token);
    if (
      payload.type !== 'google-onboarding' ||
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string'
    ) {
      throw new Error('invalid Google onboarding token claims');
    }
    return {
      subject: payload.sub,
      email: payload.email,
      ...(typeof payload.name === 'string' ? { name: payload.name } : {}),
    };
  }

  signRealtimeTicket(claims: RealtimeTicketClaims): string {
    return jwt.sign(
      { type: 'realtime', sid: claims.sid, role: claims.role },
      this.config.secret,
      {
        algorithm: 'HS256',
        subject: claims.sub,
        issuer: this.config.issuer,
        audience: this.config.audience,
        expiresIn: this.config.realtimeTicketTtlSeconds,
      },
    );
  }

  verifyRealtimeTicket(token: string): RealtimeTicketClaims {
    const payload = this.verify(token);
    if (
      payload.type !== 'realtime' ||
      typeof payload.sub !== 'string' ||
      typeof payload.sid !== 'string' ||
      typeof payload.role !== 'string'
    ) {
      throw new Error('invalid realtime ticket claims');
    }
    return { sub: payload.sub, sid: payload.sid, role: payload.role };
  }

  createOpaqueToken(): string {
    return randomBytes(32).toString('base64url');
  }

  hashOpaqueToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private verify(token: string): JwtPayload {
    const decoded = jwt.verify(token, this.config.secret, {
      algorithms: ['HS256'],
      issuer: this.config.issuer,
      audience: this.config.audience,
    });
    if (typeof decoded === 'string') throw new Error('invalid token');
    return decoded;
  }
}
