import type {
  CaptchaVerificationResult,
  CaptchaVerifier,
} from '../../core/ports/captcha-verifier.js';

type Fetcher = typeof fetch;

const VERIFY_URL = 'https://hcaptcha.com/siteverify';

interface HcaptchaApiResponse {
  success?: unknown;
  hostname?: unknown;
  'error-codes'?: unknown;
}

export class HcaptchaProvider implements CaptchaVerifier {
  constructor(
    private readonly secretKey: string,
    private readonly fetcher: Fetcher = fetch,
  ) {}

  async verify(
    token: string,
    remoteIp?: string,
  ): Promise<CaptchaVerificationResult> {
    const body = new URLSearchParams({
      secret: this.secretKey,
      response: token,
    });
    if (remoteIp) body.set('remoteip', remoteIp);

    const response = await this.fetcher(VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    const payload = (await response.json()) as HcaptchaApiResponse;
    const errorCodes = Array.isArray(payload['error-codes'])
      ? payload['error-codes'].filter(
          (code): code is string => typeof code === 'string',
        )
      : undefined;

    return {
      success: payload.success === true,
      hostname:
        typeof payload.hostname === 'string' ? payload.hostname : undefined,
      ...(errorCodes ? { errorCodes } : {}),
    };
  }
}
