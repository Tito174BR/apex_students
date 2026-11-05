export interface VerifiedIdentity {
  subject: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  pictureUrl?: string;
}

export interface IdentityProvider {
  /** Verifica um credential (ID token) emitido pelo provedor e devolve a identidade confirmada. */
  verify(credential: string): Promise<VerifiedIdentity>;
}

export const IDENTITY_PROVIDER = Symbol('IDENTITY_PROVIDER');
