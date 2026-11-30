import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  ConflictException,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  Post,
  Put,
  Req,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  CAPTCHA_VERIFIER,
  type CaptchaVerifier,
} from '../../core/ports/captcha-verifier.js';
import {
  IDENTITY_PROVIDER,
  type IdentityProvider,
  type VerifiedIdentity,
} from '../../core/ports/identity-provider.js';
import {
  normalizeOnboardingAnswers,
  type OnboardingAnswers,
} from '../../core/study/onboarding-answers.js';
import {
  AuthContextRepository,
  type AuthContext,
} from './auth-context.repository.js';

interface CaptchaVerifyBody {
  token?: unknown;
}

interface GoogleLoginBody {
  credential?: unknown;
}

interface PasswordAuthBody {
  email?: unknown;
  password?: unknown;
  name?: unknown;
  captchaToken?: unknown;
}

interface ProfileBody {
  name?: unknown;
  preferences?: unknown;
}

const SESSION_COOKIE = 'apex_session';
const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: 30 * 24 * 60 * 60 * 1000,
};

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(CAPTCHA_VERIFIER)
    private readonly captchaVerifier: CaptchaVerifier | null,
    @Inject(IDENTITY_PROVIDER)
    private readonly identityProvider: IdentityProvider | null,
    @Inject(AuthContextRepository)
    private readonly authContext: AuthContextRepository | null = null,
  ) {}

  @Post('register')
  @HttpCode(201)
  async register(
    @Body() body: PasswordAuthBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const name = this.requireText(body.name, 'name');
    const email = this.requireText(body.email, 'email');
    const password = this.requireText(body.password, 'password');
    if (name.length > 120) throw new BadRequestException('name is too long');
    if (!isEmail(email)) throw new BadRequestException('email is invalid');
    if (password.length < 8 || password.length > 128) {
      throw new BadRequestException(
        'password must have between 8 and 128 characters',
      );
    }
    await this.requireCaptcha(body.captchaToken, request);
    if (!this.authContext?.available) throw this.databaseUnavailable();

    try {
      const result = await this.authContext.register(
        email,
        password,
        name,
        metadata(request),
      );
      this.setSessionCookie(response, result.token);
      return result.context;
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ConflictException('email is already registered');
      throw error;
    }
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: PasswordAuthBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const email = this.requireText(body.email, 'email');
    const password = this.requireText(body.password, 'password');
    if (!isEmail(email)) throw new BadRequestException('email is invalid');
    await this.requireCaptcha(body.captchaToken, request);
    if (!this.authContext?.available) throw this.databaseUnavailable();
    const result = await this.authContext.login(
      email,
      password,
      metadata(request),
    );
    if (!result) throw new BadRequestException('invalid email or password');
    this.setSessionCookie(response, result.token);
    return result.context;
  }

  @Put('profile')
  async updateProfile(@Body() body: ProfileBody, @Req() request: Request) {
    const name = this.requireText(body.name, 'name');
    if (name.length > 120) throw new BadRequestException('name is too long');
    let preferences: OnboardingAnswers;
    try {
      preferences = normalizeOnboardingAnswers(body.preferences);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    if (!this.authContext?.available) throw this.databaseUnavailable();
    const context = await this.authContext.findByToken(
      readSessionToken(request),
    );
    if (!context) throw new BadRequestException('no active session');
    return this.authContext.updateProfile(context.user.id, name, preferences);
  }

  @Post('captcha/verify')
  @HttpCode(200)
  async verifyCaptcha(@Body() body: CaptchaVerifyBody) {
    if (!this.captchaVerifier) {
      throw new ServiceUnavailableException(
        'hCaptcha não está configurado. Defina HCAPTCHA_SECRET_KEY no backend.',
      );
    }
    if (typeof body.token !== 'string' || !body.token.trim()) {
      throw new BadRequestException('token is required');
    }

    const result = await this.captchaVerifier.verify(body.token);
    return { success: result.success };
  }

  @Post('google')
  @HttpCode(200)
  async loginWithGoogle(
    @Body() body: GoogleLoginBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!this.identityProvider) {
      throw new ServiceUnavailableException(
        'Login com Google não está configurado. Defina GOOGLE_CLIENT_ID no backend.',
      );
    }
    if (typeof body.credential !== 'string' || !body.credential.trim()) {
      throw new BadRequestException('credential is required');
    }

    let identity: VerifiedIdentity;
    try {
      identity = await this.identityProvider.verify(body.credential);
    } catch {
      throw new BadGatewayException(
        'Não foi possível verificar as credenciais do Google',
      );
    }
    // Sem e-mail verificado pelo Google, qualquer um poderia assumir a conta com esse e-mail.
    if (!identity.emailVerified) {
      throw new ForbiddenException('Google account email is not verified');
    }
    if (!this.authContext?.available) throw this.databaseUnavailable();
    const result = await this.authContext.loginWithGoogle(
      identity,
      metadata(request),
    );
    this.setSessionCookie(response, result.token);
    return {
      ...result.context,
      emailVerified: identity.emailVerified,
      pictureUrl: identity.pictureUrl,
    };
  }

  @Get('session')
  @HttpCode(200)
  async session(@Req() request: Request): Promise<AuthContext> {
    if (!this.authContext?.available) throw this.databaseUnavailable();
    const context = await this.authContext.findByToken(
      readSessionToken(request),
    );
    if (!context) throw new BadRequestException('no active session');
    return context;
  }

  @Delete('session')
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    if (this.authContext?.available) {
      await this.authContext.revoke(readSessionToken(request));
    }
    response.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  // Com hCaptcha configurado, login e cadastro só passam com token validado no servidor.
  private async requireCaptcha(token: unknown, request: Request) {
    if (!this.captchaVerifier) return;
    if (typeof token !== 'string' || !token.trim()) {
      throw new BadRequestException('captcha token is required');
    }
    let success: boolean;
    try {
      ({ success } = await this.captchaVerifier.verify(token, request.ip));
    } catch {
      throw new BadGatewayException('captcha verification is unavailable');
    }
    if (!success) throw new BadRequestException('captcha verification failed');
  }

  private requireText(value: unknown, field: string): string {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException(`${field} is required`);
    }
    return value.trim();
  }

  private databaseUnavailable(): ServiceUnavailableException {
    return new ServiceUnavailableException('database is not configured');
  }

  private setSessionCookie(response: Response, token: string): void {
    response.cookie(SESSION_COOKIE, token, SESSION_COOKIE_OPTIONS);
  }
}

function metadata(request: Request) {
  return {
    ipAddress: request.ip,
    userAgent: request.get('user-agent') || undefined,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}

function readSessionToken(request: Request): string {
  const cookie = request.headers.cookie
    ?.split(';')
    .find((item) => item.trim().startsWith(`${SESSION_COOKIE}=`));
  return cookie?.trim().slice(SESSION_COOKIE.length + 1) || '';
}

function isEmail(email: string): boolean {
  return email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
