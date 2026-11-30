import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { CaptchaVerifier } from '../../core/ports/captcha-verifier.js';
import type { IdentityProvider } from '../../core/ports/identity-provider.js';
import type { AuthContextRepository } from './auth-context.repository.js';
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
      const authContext = {
        available: true,
        loginWithGoogle: vi.fn().mockResolvedValue({
          token: 'session-token',
          context: {
            user: { id: 'u1', email: 'ana@gmail.com', name: 'Ana' },
            needsOnboarding: true,
          },
        }),
      } as unknown as AuthContextRepository;
      const response = { cookie: vi.fn() } as never;
      await expect(
        new AuthController(null, identityProvider, authContext).loginWithGoogle(
          { credential: 'valid' },
          { ip: '127.0.0.1', get: vi.fn() } as never,
          response,
        ),
      ).resolves.toEqual({
        user: { id: 'u1', email: 'ana@gmail.com', name: 'Ana' },
        needsOnboarding: true,
        emailVerified: true,
        pictureUrl: undefined,
      });
    });
  });

  it('rejects a Google account whose email is not verified', async () => {
    const identityProvider: IdentityProvider = {
      verify: vi.fn().mockResolvedValue({
        subject: 'g-2',
        email: 'vitima@empresa.com',
        emailVerified: false,
      }),
    };
    const loginWithGoogle = vi.fn();
    const authContext = {
      available: true,
      loginWithGoogle,
    } as unknown as AuthContextRepository;
    await expect(
      new AuthController(null, identityProvider, authContext).loginWithGoogle(
        { credential: 'valid' },
        { ip: '127.0.0.1', get: vi.fn() } as never,
        { cookie: vi.fn() } as never,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(loginWithGoogle).not.toHaveBeenCalled();
  });

  describe('captcha on password auth', () => {
    const request = { ip: '203.0.113.5', get: vi.fn() } as never;
    const credentials = { email: 'ana@example.com', password: 'password' };

    it('rejects login without a captcha token before touching persistence', async () => {
      const login = vi.fn();
      const authContext = {
        available: true,
        login,
      } as unknown as AuthContextRepository;
      const verifier: CaptchaVerifier = { verify: vi.fn() };
      await expect(
        new AuthController(verifier, null, authContext).login(
          credentials,
          request,
          {} as never,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(login).not.toHaveBeenCalled();
    });

    it('rejects register when hCaptcha refuses the token', async () => {
      const register = vi.fn();
      const authContext = {
        available: true,
        register,
      } as unknown as AuthContextRepository;
      const verifier: CaptchaVerifier = {
        verify: vi.fn().mockResolvedValue({ success: false }),
      };
      await expect(
        new AuthController(verifier, null, authContext).register(
          { ...credentials, name: 'Ana', captchaToken: 'bad' },
          request,
          {} as never,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(register).not.toHaveBeenCalled();
    });

    it('logs in once hCaptcha accepts the token', async () => {
      const authContext = {
        available: true,
        login: vi.fn().mockResolvedValue({
          token: 'session-token',
          context: { user: { id: 'u1' }, needsOnboarding: false },
        }),
      } as unknown as AuthContextRepository;
      const verify = vi.fn().mockResolvedValue({ success: true });
      await expect(
        new AuthController({ verify }, null, authContext).login(
          { ...credentials, captchaToken: 'ok' },
          request,
          { cookie: vi.fn() } as never,
        ),
      ).resolves.toMatchObject({ user: { id: 'u1' } });
      expect(verify).toHaveBeenCalledWith('ok', '203.0.113.5');
    });
  });

  describe('register', () => {
    it('rejects short passwords before touching persistence', async () => {
      const controller = new AuthController(null, null, null);
      await expect(
        controller.register(
          { name: 'Ana', email: 'ana@example.com', password: 'short' },
          {} as never,
          {} as never,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('persists the session and returns the context', async () => {
      const authContext = {
        available: true,
        register: vi.fn().mockResolvedValue({
          token: 'session-token',
          context: {
            user: { id: 'u1', email: 'ana@example.com', name: 'Ana' },
            needsOnboarding: false,
          },
        }),
      } as unknown as AuthContextRepository;
      const response = { cookie: vi.fn() } as never;
      const controller = new AuthController(null, null, authContext);
      await expect(
        controller.register(
          { name: 'Ana', email: 'ana@example.com', password: 'password' },
          { ip: '127.0.0.1', get: vi.fn() } as never,
          response,
        ),
      ).resolves.toMatchObject({ user: { email: 'ana@example.com' } });
      expect(response.cookie).toHaveBeenCalledWith(
        'apex_session',
        'session-token',
        expect.any(Object),
      );
    });
  });

  describe('updateProfile', () => {
    it('persists onboarding preferences for the authenticated student', async () => {
      const updateProfile = vi.fn().mockResolvedValue({
        displayName: 'Ana',
        preferences: { primaryGoal: 'enem' },
      });
      const authContext = {
        available: true,
        findByToken: vi.fn().mockResolvedValue({ user: { id: 'student-1' } }),
        updateProfile,
      } as unknown as AuthContextRepository;

      await expect(
        new AuthController(null, null, authContext).updateProfile(
          { name: 'Ana', preferences: { primaryGoal: 'enem' } },
          { headers: { cookie: 'apex_session=token' } } as never,
        ),
      ).resolves.toEqual({
        displayName: 'Ana',
        preferences: { primaryGoal: 'enem' },
      });
      expect(updateProfile).toHaveBeenCalledWith(
        'student-1',
        'Ana',
        expect.objectContaining({ primaryGoal: 'enem', goals: ['enem'] }),
      );
    });

    it('rejects onboarding answers outside the known options', async () => {
      const updateProfile = vi.fn();
      const authContext = {
        available: true,
        findByToken: vi.fn().mockResolvedValue({ user: { id: 'student-1' } }),
        updateProfile,
      } as unknown as AuthContextRepository;

      await expect(
        new AuthController(null, null, authContext).updateProfile(
          {
            name: 'Ana',
            preferences: { primaryGoal: 'enem', weeklyHours: '40h' },
          },
          { headers: { cookie: 'apex_session=token' } } as never,
        ),
      ).rejects.toThrow('weeklyHours is invalid');
      expect(updateProfile).not.toHaveBeenCalled();
    });
  });
});
