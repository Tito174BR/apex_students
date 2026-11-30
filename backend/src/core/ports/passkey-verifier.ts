/** Cerimônias WebAuthn (ADR-013). O domínio (rpId) e a origem vêm do pedido já validado. */
export interface PasskeyVerifier {
  registrationOptions(input: {
    rpId: string;
    userId: string;
    userName: string;
    displayName: string;
    excludeCredentialIds: string[];
  }): Promise<{ options: unknown; challenge: string }>;
  verifyRegistration(input: {
    response: unknown;
    expectedChallenge: string;
    origin: string;
    rpId: string;
  }): Promise<{
    credentialId: string;
    publicKey: string;
    signCount: number;
    transports: string[];
  } | null>;
  authenticationOptions(input: {
    rpId: string;
    credentials: { credentialId: string; transports: string[] }[];
  }): Promise<{ options: unknown; challenge: string }>;
  /** Novo contador da credencial usada, ou `null` se a assinatura não vale. */
  verifyAuthentication(input: {
    response: unknown;
    expectedChallenge: string;
    origin: string;
    rpId: string;
    credential: {
      credentialId: string;
      publicKey: string;
      signCount: number;
      transports: string[];
    };
  }): Promise<{ signCount: number } | null>;
  /** Id da credencial que o navegador diz ter usado (para achar a chave pública). */
  credentialIdOf(response: unknown): string | null;
}

export const PASSKEY_VERIFIER = Symbol('PASSKEY_VERIFIER');
