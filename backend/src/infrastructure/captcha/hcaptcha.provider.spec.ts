import { HcaptchaProvider } from './hcaptcha.provider.js';

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('HcaptchaProvider', () => {
  it('posts the secret and token to the siteverify endpoint', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(jsonResponse({ success: true, hostname: 'app.test' }));
    const provider = new HcaptchaProvider('my-secret', fetcher);

    const result = await provider.verify('token-abc', '203.0.113.5');

    expect(fetcher).toHaveBeenCalledWith(
      'https://hcaptcha.com/siteverify',
      expect.objectContaining({ method: 'POST' }),
    );
    const [, init] = fetcher.mock.calls[0] as [string, RequestInit];
    const body = new URLSearchParams(init.body as string);
    expect(body.get('secret')).toBe('my-secret');
    expect(body.get('response')).toBe('token-abc');
    expect(body.get('remoteip')).toBe('203.0.113.5');
    expect(result).toEqual({ success: true, hostname: 'app.test' });
  });

  it('does not wait forever for hCaptcha (login and sign-up depend on it)', async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ success: true }));
    await new HcaptchaProvider('my-secret', fetcher).verify('token');

    const [, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.signal?.aborted).toBe(false);
  });

  it('surfaces hCaptcha error codes on failure', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      jsonResponse({
        success: false,
        'error-codes': ['invalid-input-response'],
      }),
    );
    const provider = new HcaptchaProvider('my-secret', fetcher);

    const result = await provider.verify('bad-token');

    expect(result.success).toBe(false);
    expect(result.errorCodes).toEqual(['invalid-input-response']);
  });
});
