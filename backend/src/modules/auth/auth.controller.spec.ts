import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { CaptchaVerifier } from '../../core/ports/captcha-verifier.js';
import type { IdentityProvider } from '../../core/ports/identity-provider.js';
import { AuthController } from './auth.controller.js';

describe('AuthController', () => {
  describe('verifyCaptcha', () => {
    it('rejects when hCaptcha is not configured', async () => {
      const controller = new AuthController(null, null);
      await expect(controller.verifyCaptcha({ token: 'abc' })).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('rejects a missing token', async () => {
      const verifier: CaptchaVerifier = { verify: vi.fn() };
      const controller = new AuthController(verifier, null);
      await expect(controller.verifyCaptcha({})).rejects.toThrow(
        BadRequestException,
      );
    });

    it('returns the verifier result', async () => {
      const verifier: CaptchaVerifier = {
        verify: vi.fn().mockResolvedValue({ success: true }),
      };
      const controller = new AuthController(verifier, null);
      await expect(controller.verifyCaptcha({ token: 'abc' })).resolves.toEqual(
        { success: true },
      );
    });
  });

  describe('loginWithGoogle', () => {
    it('rejects when Google login is not configured', async () => {
      const controller = new AuthController(null, null);
      await expect(
        controller.loginWithGoogle({ credential: 'abc' }),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('rejects a missing credential', async () => {
      const identityProvider: IdentityProvider = { verify: vi.fn() };
      const controller = new AuthController(null, identityProvider);
      await expect(controller.loginWithGoogle({})).rejects.toThrow(
        BadRequestException,
      );
    });

    it('returns the verified profile', async () => {
      const identityProvider: IdentityProvider = {
        verify: vi.fn().mockResolvedValue({
          subject: 'g-1',
          email: 'ana@gmail.com',
          emailVerified: true,
          name: 'Ana',
        }),
      };
      const controller = new AuthController(null, identityProvider);
      await expect(
        controller.loginWithGoogle({ credential: 'valid' }),
      ).resolves.toEqual({
        email: 'ana@gmail.com',
        emailVerified: true,
        name: 'Ana',
        pictureUrl: undefined,
      });
    });
  });
});
