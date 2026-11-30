import type {
  CaptchaVerificationResult,
  CaptchaVerifier,
} from '../../core/ports/captcha-verifier.js';

type Fetcher = typeof fetch;

const VERIFY_URL = 'https://hcaptcha.com/siteverify';
/** Está no caminho do login e do cadastro: sem limite, uma lentidão do hCaptcha prende todos. */
const VERIFY_TIMEOUT_MS = 5_000;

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
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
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
