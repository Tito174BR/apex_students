import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import type { PasskeyVerifier } from '../../core/ports/passkey-verifier.js';

const RP_NAME = 'Apex Student';
const TIMEOUT_MS = 120_000;

/** Adapter do SimpleWebAuthn. Exige verificação do usuário (biometria/PIN) no aparelho. */
export class SimpleWebAuthnPasskeyVerifier implements PasskeyVerifier {
  async registrationOptions(input: {
    rpId: string;
    userId: string;
    userName: string;
    displayName: string;
    excludeCredentialIds: string[];
  }) {
    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID: input.rpId,
      userID: new TextEncoder().encode(input.userId),
      userName: input.userName,
      userDisplayName: input.displayName,
      timeout: TIMEOUT_MS,
      attestationType: 'none',
      excludeCredentials: input.excludeCredentialIds.map((id) => ({ id })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'required',
      },
    });
    return { options, challenge: options.challenge };
  }

  async verifyRegistration(input: {
    response: unknown;
    expectedChallenge: string;
    origin: string;
    rpId: string;
  }) {
    try {
      const result = await verifyRegistrationResponse({
        response: input.response as RegistrationResponseJSON,
        expectedChallenge: input.expectedChallenge,
        expectedOrigin: input.origin,
        expectedRPID: input.rpId,
        requireUserVerification: true,
      });
      if (!result.verified) return null;
      const { credential } = result.registrationInfo;
      return {
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString('base64url'),
        signCount: credential.counter,
        transports: credential.transports ?? [],
      };
    } catch {
      return null;
    }
  }

  async authenticationOptions(input: {
    rpId: string;
    credentials: { credentialId: string; transports: string[] }[];
  }) {
    const options = await generateAuthenticationOptions({
      rpID: input.rpId,
      timeout: TIMEOUT_MS,
      userVerification: 'required',
      allowCredentials: input.credentials.map((c) => ({
        id: c.credentialId,
        transports: c.transports as AuthenticatorTransport[],
      })),
    });
    return { options, challenge: options.challenge };
  }

  async verifyAuthentication(input: {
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
  }) {
    try {
      const result = await verifyAuthenticationResponse({
        response: input.response as AuthenticationResponseJSON,
        expectedChallenge: input.expectedChallenge,
        expectedOrigin: input.origin,
        expectedRPID: input.rpId,
        requireUserVerification: true,
        credential: {
          id: input.credential.credentialId,
          publicKey: new Uint8Array(
            Buffer.from(input.credential.publicKey, 'base64url'),
          ),
          counter: input.credential.signCount,
          transports: input.credential.transports as AuthenticatorTransport[],
        },
      });
      return result.verified
        ? { signCount: result.authenticationInfo.newCounter }
        : null;
    } catch {
      return null;
    }
  }

  credentialIdOf(response: unknown): string | null {
    const id = (response as { id?: unknown } | null)?.id;
    return typeof id === 'string' && id.length > 0 && id.length <= 1024
      ? id
      : null;
  }
}
