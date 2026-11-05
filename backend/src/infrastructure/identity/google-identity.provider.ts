import { OAuth2Client } from 'google-auth-library';
import type {
  IdentityProvider,
  VerifiedIdentity,
} from '../../core/ports/identity-provider.js';

// Só a parte do OAuth2Client que de fato usamos — facilita injetar um fake nos testes.
export interface IdTokenVerifierClient {
  verifyIdToken(options: { idToken: string; audience: string }): Promise<{
    getPayload(): unknown;
  }>;
}

export class GoogleIdentityProvider implements IdentityProvider {
  constructor(
    private readonly clientId: string,
    private readonly client: IdTokenVerifierClient = new OAuth2Client(),
  ) {}

  async verify(credential: string): Promise<VerifiedIdentity> {
    const ticket = await this.client.verifyIdToken({
      idToken: credential,
      audience: this.clientId,
    });
    const payload = ticket.getPayload() as Record<string, unknown> | undefined;
    if (
      !payload ||
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string'
    ) {
      throw new Error('Google ID token payload is missing required claims');
    }

    return {
      subject: payload.sub,
      email: payload.email,
      emailVerified: payload.email_verified === true,
      ...(typeof payload.name === 'string' ? { name: payload.name } : {}),
      ...(typeof payload.picture === 'string'
        ? { pictureUrl: payload.picture }
        : {}),
    };
  }
}
