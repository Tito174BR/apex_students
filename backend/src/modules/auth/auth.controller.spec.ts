import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { CaptchaVerifier } from '../../core/ports/captcha-verifier.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { IdentityProvider } from '../../core/ports/identity-provider.js';
import type { AuthConfig } from '../../platform/config/auth-config.js';
import { AuthController } from './auth.controller.js';
import { AuthServiceError, type AuthService } from './auth.service.js';

const config: AuthConfig = {
  hcaptchaSecretKey: undefined,
  googleClientId: undefined,
  jwtSecret: undefined,
  jwtIssuer: 'test',
  jwtAudience: 'test',
  accessTokenTtlSeconds: 900,
  refreshTokenTtlDays: 30,
  googleOnboardingTtlSeconds: 600,
  realtimeTicketTtlSeconds: 30,
  termsVersion: 'v1',
  secureCookies: false,
  skipCaptchaOnLocalhost: false,
  requireEmailVerification: false,
  webauthnOrigins: [],
};
const request = { headers: {} } as Request;
const response = {
  cookie: vi.fn(),
  clearCookie: vi.fn(),
} as unknown as Response;

function service(overrides: Partial<AuthService> = {}): AuthService {
  return overrides as AuthService;
}

describe('AuthController recuperação de senha', () => {
  it('forgot exige o captcha antes de chamar o caso de uso', async () => {
    const requestPasswordReset = vi.fn().mockResolvedValue(undefined);
    const verify = vi.fn().mockResolvedValue({ success: false });
    const controller = new AuthController(
      { verify } as unknown as CaptchaVerifier,
      null,
      service({ requestPasswordReset }),
      { ...config, hcaptchaSecretKey: 'secret' },
    );
    await expect(
      controller.forgotPassword({ email: 'ana@example.com' }, request),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(requestPasswordReset).not.toHaveBeenCalled();
  });

  it('forgot e reset encaminham os dados e traduzem o token inválido em 400', async () => {
    const requestPasswordReset = vi.fn().mockResolvedValue(undefined);
    const resetPassword = vi
      .fn()
      .mockRejectedValue(new AuthServiceError('INVALID_RESET_TOKEN', 'x'));
    const controller = new AuthController(
      null,
      null,
      service({ requestPasswordReset, resetPassword }),
      config,
    );
    await controller.forgotPassword({ email: 'ana@example.com' }, request);
    expect(requestPasswordReset).toHaveBeenCalledWith('ana@example.com');
    await expect(
      controller.resetPassword({ token: 't', newPassword: 'novaSenha123' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('AuthController', () => {
  it('encaminha PATCH /auth/me ao caso de uso autenticado', async () => {
    const updateProfile = vi.fn().mockResolvedValue({
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Nome Novo',
    });
    const controller = new AuthController(
      null,
      null,
      service({ updateProfile }),
      config,
    );
    const account = {
      id: '00000000-0000-4000-8000-000000000001',
    } as AuthAccount;
    const input = {
      name: 'Nome Novo',
      username: 'nome_novo',
      discriminator: '1234',
    };

    await expect(controller.updateMe(account, input)).resolves.toMatchObject({
      name: 'Nome Novo',
    });
    expect(updateProfile).toHaveBeenCalledWith(account.id, input);
  });

  it('refresh sem token novo não mexe no cookie da outra aba', async () => {
    const cookie = vi.fn();
    const refresh = vi.fn().mockResolvedValue({
      user: {},
      accessToken: 't',
      refreshToken: null,
      expiresIn: 900,
    });
    const controller = new AuthController(
      null,
      null,
      service({ refresh }),
      config,
    );
    const req = { headers: { cookie: 'kairya_refresh=old' } } as Request;

    await controller.refresh(req, { cookie } as unknown as Response);

    expect(cookie).not.toHaveBeenCalled();
  });

  describe('captcha em login e cadastro', () => {
    const credentials = { email: 'a@b.com', password: 'senha-forte-123' };
    const session = {
      user: {},
      accessToken: 't',
      refreshToken: 'r',
      expiresIn: 900,
    };

    it('recusa o login sem token ou com token inválido, sem tocar no serviço', async () => {
      const login = vi.fn().mockResolvedValue(session);
      const verify = vi.fn().mockResolvedValue({ success: false });
      const controller = new AuthController(
        { verify },
        null,
        service({ login }),
        config,
      );
      await expect(
        controller.login(credentials, request, response),
      ).rejects.toThrow(BadRequestException);
      await expect(
        controller.login(
          { ...credentials, captchaToken: 'ruim' },
          request,
          response,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(login).not.toHaveBeenCalled();
    });

    it('deixa passar com token válido e o cadastro do Google dispensa o captcha', async () => {
      const login = vi.fn().mockResolvedValue(session);
      const register = vi.fn().mockResolvedValue(session);
      const verify = vi.fn().mockResolvedValue({ success: true });
      const controller = new AuthController(
        { verify },
        null,
        service({ login, register }),
        config,
      );
      await controller.login(
        { ...credentials, captchaToken: 'ok' },
        request,
        response,
      );
      expect(login).toHaveBeenCalled();
      await controller.register(
        { googleOnboardingToken: 'g' } as never,
        request,
        response,
      );
      expect(register).toHaveBeenCalled();
      expect(verify).toHaveBeenCalledTimes(1);
    });

    it('dispensa o captcha em localhost só com a flag de dev', async () => {
      const login = vi.fn().mockResolvedValue(session);
      const verify = vi.fn().mockResolvedValue({ success: false });
      const local = {
        headers: { origin: 'http://localhost:5173' },
        hostname: 'api',
      } as unknown as Request;
      const dev = new AuthController({ verify }, null, service({ login }), {
        ...config,
        skipCaptchaOnLocalhost: true,
      });
      await dev.login(credentials, local, response);
      expect(login).toHaveBeenCalledTimes(1);
      expect(verify).not.toHaveBeenCalled();

      const prod = new AuthController(
        { verify },
        null,
        service({ login }),
        config,
      );
      await expect(prod.login(credentials, local, response)).rejects.toThrow(
        BadRequestException,
      );
      expect(login).toHaveBeenCalledTimes(1);
    });
  });

  describe('verifyCaptcha', () => {
    it('rejects when hCaptcha is not configured', async () => {
      const controller = new AuthController(null, null, service(), config);
      await expect(controller.verifyCaptcha({ token: 'abc' })).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('rejects a missing token', async () => {
      const verifier: CaptchaVerifier = { verify: vi.fn() };
      const controller = new AuthController(verifier, null, service(), config);
      await expect(controller.verifyCaptcha({})).rejects.toThrow(
        BadRequestException,
      );
    });

    it('returns the verifier result', async () => {
      const verifier: CaptchaVerifier = {
        verify: vi.fn().mockResolvedValue({ success: true }),
      };
      const controller = new AuthController(verifier, null, service(), config);
      await expect(controller.verifyCaptcha({ token: 'abc' })).resolves.toEqual(
        { success: true },
      );
    });
  });

  describe('loginWithGoogle', () => {
    it('rejects when Google login is not configured', async () => {
      const controller = new AuthController(null, null, service(), config);
      await expect(
        controller.loginWithGoogle({ credential: 'abc' }, request, response),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('rejects a missing credential', async () => {
      const identityProvider: IdentityProvider = { verify: vi.fn() };
      const controller = new AuthController(
        null,
        identityProvider,
        service(),
        config,
      );
      await expect(
        controller.loginWithGoogle({}, request, response),
      ).rejects.toThrow(BadRequestException);
    });

    it('delegates a verified identity to the auth use-case', async () => {
      const identity = {
        subject: 'g-1',
        email: 'ana@gmail.com',
        emailVerified: true,
        name: 'Ana',
      };
      const identityProvider: IdentityProvider = {
        verify: vi.fn().mockResolvedValue(identity),
      };
      const result = {
        onboardingRequired: true as const,
        googleOnboardingToken: 'signed',
        profile: { email: identity.email, name: identity.name },
      };
      const loginWithGoogle = vi.fn().mockResolvedValue(result);
      const controller = new AuthController(
        null,
        identityProvider,
        service({ loginWithGoogle }),
        config,
      );

      await expect(
        controller.loginWithGoogle({ credential: 'valid' }, request, response),
      ).resolves.toEqual(result);
      expect(loginWithGoogle).toHaveBeenCalledWith(identity, {});
    });
  });
});
