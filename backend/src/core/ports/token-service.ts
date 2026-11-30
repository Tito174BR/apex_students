export interface AccessTokenClaims {
  sub: string;
  sid: string;
  email: string;
  role: string;
}

export interface GoogleOnboardingClaims {
  subject: string;
  email: string;
  name?: string;
}

export interface RealtimeTicketClaims {
  sub: string;
  sid: string;
  role: string;
}

export interface TokenService {
  signAccessToken(claims: AccessTokenClaims): string;
  verifyAccessToken(token: string): AccessTokenClaims;
  signGoogleOnboardingToken(claims: GoogleOnboardingClaims): string;
  verifyGoogleOnboardingToken(token: string): GoogleOnboardingClaims;
  signRealtimeTicket(claims: RealtimeTicketClaims): string;
  verifyRealtimeTicket(token: string): RealtimeTicketClaims;
  createOpaqueToken(): string;
  hashOpaqueToken(token: string): string;
}

export const TOKEN_SERVICE = Symbol('TOKEN_SERVICE');
