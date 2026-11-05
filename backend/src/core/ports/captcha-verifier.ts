export interface CaptchaVerificationResult {
  success: boolean;
  hostname?: string;
  errorCodes?: string[];
}

export interface CaptchaVerifier {
  verify(token: string, remoteIp?: string): Promise<CaptchaVerificationResult>;
}

export const CAPTCHA_VERIFIER = Symbol('CAPTCHA_VERIFIER');
