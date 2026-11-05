import {
  GoogleIdentityProvider,
  type IdTokenVerifierClient,
} from './google-identity.provider.js';

function fakeClient(
  payload: Record<string, unknown> | undefined,
): IdTokenVerifierClient {
  return {
    verifyIdToken: vi.fn().mockResolvedValue({ getPayload: () => payload }),
  };
}

describe('GoogleIdentityProvider', () => {
  it('verifies the token against the configured client id', async () => {
    const client = fakeClient({
      sub: 'google-user-1',
      email: 'ana@gmail.com',
      email_verified: true,
      name: 'Ana Beatriz',
      picture: 'https://example.test/ana.jpg',
    });
    const provider = new GoogleIdentityProvider('my-client-id', client);

    const identity = await provider.verify('fake-credential');

    expect(client.verifyIdToken).toHaveBeenCalledWith({
      idToken: 'fake-credential',
      audience: 'my-client-id',
    });
    expect(identity).toEqual({
      subject: 'google-user-1',
      email: 'ana@gmail.com',
      emailVerified: true,
      name: 'Ana Beatriz',
      pictureUrl: 'https://example.test/ana.jpg',
    });
  });

  it('rejects a payload missing required claims', async () => {
    const provider = new GoogleIdentityProvider(
      'my-client-id',
      fakeClient({ sub: 'only-sub' }),
    );
    await expect(provider.verify('bad-credential')).rejects.toThrow(
      /required claims/,
    );
  });

  it('rejects when there is no payload at all', async () => {
    const provider = new GoogleIdentityProvider(
      'my-client-id',
      fakeClient(undefined),
    );
    await expect(provider.verify('bad-credential')).rejects.toThrow(
      /required claims/,
    );
  });

  it('treats an unverified email as emailVerified: false', async () => {
    const client = fakeClient({ sub: 'u2', email: 'x@gmail.com' });
    const provider = new GoogleIdentityProvider('my-client-id', client);
    const identity = await provider.verify('cred');
    expect(identity.emailVerified).toBe(false);
  });
});
