import {
  BadGatewayException,
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  AuthInputError,
  type RegistrationInput,
} from '../../core/identity/auth-policy.js';
import {
  CAPTCHA_VERIFIER,
  type CaptchaVerifier,
} from '../../core/ports/captcha-verifier.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import {
  IDENTITY_PROVIDER,
  type IdentityProvider,
} from '../../core/ports/identity-provider.js';
import {
  AUTH_CONFIG,
  type AuthConfig,
} from '../../platform/config/auth-config.js';
import { MfaInputError } from '../../core/identity/mfa.js';
import { AuthGuard, OpenWhenClosedBetaLocked } from './auth.guard.js';
import {
  AuthService,
  AuthServiceError,
  type AuthSessionResult,
} from './auth.service.js';
import { CurrentAccount } from './current-account.decorator.js';
import { CurrentSessionId } from './current-session-id.decorator.js';
import { MfaService, type MfaVerifyInput } from './mfa.service.js';

const REFRESH_COOKIE = 'kairya_refresh';
const REFRESH_COOKIE_PATH = '/api/v1/auth';

interface CaptchaVerifyBody {
  token?: unknown;
}

interface CaptchaProtectedBody {
  captchaToken?: unknown;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** O proxy do Vite troca o Host (changeOrigin), então o Origin do navegador também vale. */
function isLocalRequest(request: Request): boolean {
  if (LOCAL_HOSTS.has(request.hostname)) return true;
  const origin = request.headers.origin;
  if (typeof origin !== 'string') return false;
  try {
    return LOCAL_HOSTS.has(new URL(origin).hostname);
  } catch {
    return false;
  }
}

interface GoogleLoginBody {
  credential?: unknown;
}

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(CAPTCHA_VERIFIER)
    private readonly captchaVerifier: CaptchaVerifier | null,
    @Inject(IDENTITY_PROVIDER)
    private readonly identityProvider: IdentityProvider | null,
    private readonly authService: AuthService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
    @Inject(MfaService) private readonly mfa: MfaService | null = null,
  ) {}

  @Post('captcha/verify')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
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

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60 * 60_000 } })
  async register(
    @Body()
    body: RegistrationInput &
      CaptchaProtectedBody & {
        googleOnboardingToken?: unknown;
        closedBetaInviteToken?: unknown;
      },
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    // Cadastro vindo do Google já passou pela verificação do Google.
    if (typeof body.googleOnboardingToken !== 'string') {
      await this.requireCaptcha(body.captchaToken, request);
    }
    return this.handle(async () => {
      const result = await this.authService.register(body, metadata(request));
      this.setRefreshCookie(response, result);
      return publicSession(result);
    });
  }

  @Post('login')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  async login(
    @Body()
    body: { email?: unknown; password?: unknown } & CaptchaProtectedBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.requireCaptcha(body.captchaToken, request);
    return this.handle(async () => {
      const result = await this.authService.login(body, metadata(request));
      if ('mfaRequired' in result) return result;
      this.setRefreshCookie(response, result);
      return publicSession(result);
    });
  }

  @Post('google')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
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
    let identity;
    try {
      identity = await this.identityProvider.verify(body.credential);
    } catch {
      throw new BadGatewayException(
        'Não foi possível verificar as credenciais do Google',
      );
    }
    return this.handle(async () => {
      const result = await this.authService.loginWithGoogle(
        identity,
        metadata(request),
      );
      if ('onboardingRequired' in result || 'mfaRequired' in result)
        return result;
      this.setRefreshCookie(response, result);
      return publicSession(result);
    });
  }

  /** Segundo passo do login: prova o fator e só então entrega a sessão (ADR-013). */
  @Post('mfa/verify')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  async verifyMfa(
    @Body() body: MfaVerifyInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.handle(async () => {
      const result = await this.authService.verifyMfa(
        body ?? {},
        metadata(request),
        request.headers.origin,
      );
      this.setRefreshCookie(response, result);
      return publicSession(result);
    });
  }

  @Post('mfa/email')
  @Throttle({ default: { limit: 5, ttl: 10 * 60_000 } })
  @HttpCode(204)
  async sendMfaEmail(
    @Body() body: { challengeToken?: unknown },
  ): Promise<void> {
    await this.handle(() =>
      this.authService.sendMfaEmailCode(body?.challengeToken),
    );
  }

  @Post('mfa/passkey/options')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  async mfaPasskeyOptions(
    @Body() body: { challengeToken?: unknown },
    @Req() request: Request,
  ) {
    return this.handle(() =>
      this.authService.mfaPasskeyOptions(
        body?.challengeToken,
        request.headers.origin,
      ),
    );
  }

  @Get('mfa')
  @UseGuards(AuthGuard)
  async mfaStatus(@CurrentAccount() account: AuthAccount) {
    return this.handle(() => this.requireMfa().status(account));
  }

  @Post('mfa/totp')
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @HttpCode(200)
  async startTotp(
    @CurrentAccount() account: AuthAccount,
    @Body() body: { label?: unknown },
  ) {
    return this.handle(() => this.requireMfa().startTotp(account, body?.label));
  }

  @Post('mfa/totp/confirm')
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  async confirmTotp(
    @CurrentAccount() account: AuthAccount,
    @CurrentSessionId() sessionId: string,
    @Body() body: { code?: unknown },
  ) {
    return this.handle(() =>
      this.requireMfa().confirmTotp(account, sessionId, body?.code),
    );
  }

  @Post('mfa/passkey/register/options')
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  async passkeyRegistrationOptions(
    @CurrentAccount() account: AuthAccount,
    @Req() request: Request,
  ) {
    return this.handle(() =>
      this.requireMfa().passkeyRegistrationOptions(
        account,
        request.headers.origin,
      ),
    );
  }

  @Post('mfa/passkey/register')
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  async registerPasskey(
    @CurrentAccount() account: AuthAccount,
    @CurrentSessionId() sessionId: string,
    @Body()
    body: { enrollToken?: unknown; response?: unknown; label?: unknown },
    @Req() request: Request,
  ) {
    return this.handle(() =>
      this.requireMfa().registerPasskey(
        account,
        sessionId,
        body ?? {},
        request.headers.origin,
      ),
    );
  }

  @Delete('mfa/factors/:id')
  @UseGuards(AuthGuard)
  @HttpCode(204)
  async removeMfaFactor(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
  ): Promise<void> {
    await this.handle(() => this.requireMfa().removeFactor(account, id));
  }

  @Post('mfa/recovery-codes')
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 5, ttl: 60 * 60_000 } })
  @HttpCode(200)
  async regenerateRecoveryCodes(@CurrentAccount() account: AuthAccount) {
    return this.handle(() =>
      this.requireMfa().regenerateRecoveryCodes(account),
    );
  }

  /** Contenção: derruba todas as outras sessões da conta. */
  @Post('sessions/revoke-others')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  async revokeOtherSessions(
    @CurrentAccount() account: AuthAccount,
    @CurrentSessionId() sessionId: string,
  ) {
    return this.handle(() =>
      this.authService.revokeOtherSessions(account.id, sessionId),
    );
  }

  @Post('refresh')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(200)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.handle(async () => {
      const result = await this.authService.refresh(refreshCookie(request));
      this.setRefreshCookie(response, result);
      return publicSession(result);
    });
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.handle(() => this.authService.logout(refreshCookie(request)));
    this.clearRefreshCookie(response);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  @OpenWhenClosedBetaLocked()
  async me(@CurrentAccount() account: AuthAccount) {
    return this.handle(() => this.authService.me(account.id));
  }

  @Patch('me')
  @UseGuards(AuthGuard)
  async updateMe(
    @CurrentAccount() account: AuthAccount,
    @Body()
    body: { name?: unknown; username?: unknown; discriminator?: unknown },
  ) {
    return this.handle(() => this.authService.updateProfile(account.id, body));
  }

  @Post('google/link')
  @UseGuards(AuthGuard)
  @HttpCode(204)
  async linkGoogle(
    @CurrentAccount() account: AuthAccount,
    @Body() body: GoogleLoginBody,
  ): Promise<void> {
    if (!this.identityProvider) {
      throw new ServiceUnavailableException(
        'Login com Google não configurado.',
      );
    }
    if (typeof body.credential !== 'string' || !body.credential.trim()) {
      throw new BadRequestException('credential is required');
    }
    let identity;
    try {
      identity = await this.identityProvider.verify(body.credential);
    } catch {
      throw new BadGatewayException(
        'Não foi possível verificar as credenciais do Google',
      );
    }
    await this.handle(() => this.authService.linkGoogle(account.id, identity));
  }

  @Post('verify-password')
  @UseGuards(AuthGuard)
  @HttpCode(204)
  async verifyPassword(
    @CurrentAccount() account: AuthAccount,
    @Body() body: { password?: unknown },
  ): Promise<void> {
    await this.handle(() =>
      this.authService.verifyPassword(account.id, body.password),
    );
  }

  @Post('change-password')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  async changePassword(
    @CurrentAccount() account: AuthAccount,
    @Body() body: { currentPassword?: unknown; newPassword?: unknown },
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.handle(async () => {
      const result = await this.authService.changePassword(
        account.id,
        body,
        metadata(request),
      );
      this.setRefreshCookie(response, result);
      return publicSession(result);
    });
  }

  @Delete('account')
  @UseGuards(AuthGuard)
  @OpenWhenClosedBetaLocked()
  @HttpCode(204)
  async deleteAccount(
    @CurrentAccount() account: AuthAccount,
    @Body() body: { password?: unknown; confirmation?: unknown },
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.handle(() =>
      this.authService.deleteAccount(account.id, body ?? {}),
    );
    this.clearRefreshCookie(response);
  }

  @Post('email/verify')
  @HttpCode(204)
  async verifyEmail(@Body() body: { token?: unknown }): Promise<void> {
    await this.handle(() => this.authService.verifyEmail(body.token));
  }

  @Post('password/forgot')
  @Throttle({ default: { limit: 5, ttl: 60 * 60_000 } })
  @HttpCode(204)
  async forgotPassword(
    @Body() body: { email?: unknown } & CaptchaProtectedBody,
    @Req() request: Request,
  ): Promise<void> {
    await this.requireCaptcha(body.captchaToken, request);
    await this.handle(() => this.authService.requestPasswordReset(body.email));
  }

  @Post('password/reset')
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @HttpCode(204)
  async resetPassword(
    @Body() body: { token?: unknown; newPassword?: unknown },
  ): Promise<void> {
    await this.handle(() => this.authService.resetPassword(body));
  }

  /** A pessoa fechou a tela de boas-vindas do beta: não mostrar de novo. */
  @Post('beta/welcome-seen')
  @UseGuards(AuthGuard)
  @HttpCode(204)
  async betaWelcomeSeen(@CurrentAccount() account: AuthAccount): Promise<void> {
    await this.handle(() => this.authService.markBetaWelcomeSeen(account.id));
  }

  /** Fechou a boas-vindas do closed beta. */
  @Post('closed-beta/welcome-seen')
  @UseGuards(AuthGuard)
  @HttpCode(204)
  async closedBetaWelcomeSeen(
    @CurrentAccount() account: AuthAccount,
  ): Promise<void> {
    await this.handle(() =>
      this.authService.markClosedBetaWelcomeSeen(account.id),
    );
  }

  @Post('email/resend')
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @HttpCode(200)
  async resendVerification(@CurrentAccount() account: AuthAccount) {
    return this.handle(() => this.authService.resendVerification(account.id));
  }

  /**
   * Sem `HCAPTCHA_SECRET_KEY` o captcha fica desligado (dev); com ele, o token é obrigatório,
   * exceto em localhost fora de produção (o Host é do cliente, então nunca vale em produção).
   */
  private async requireCaptcha(
    token: unknown,
    request: Request,
  ): Promise<void> {
    if (!this.captchaVerifier) return;
    if (this.config.skipCaptchaOnLocalhost && isLocalRequest(request)) return;
    if (typeof token !== 'string' || !token.trim()) {
      throw new BadRequestException('Confirme que você não é um robô.');
    }
    let success = false;
    try {
      ({ success } = await this.captchaVerifier.verify(token, request.ip));
    } catch {
      throw new BadGatewayException(
        'Não foi possível verificar o captcha agora. Tente de novo.',
      );
    }
    if (!success) {
      throw new BadRequestException('Confirme que você não é um robô.');
    }
  }

  private setRefreshCookie(
    response: Response,
    session: AuthSessionResult,
  ): void {
    if (!session.refreshToken) return;
    response.cookie(REFRESH_COOKIE, session.refreshToken, {
      httpOnly: true,
      secure: this.config.secureCookies,
      sameSite: 'strict',
      path: REFRESH_COOKIE_PATH,
      maxAge: this.config.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
    });
  }

  private clearRefreshCookie(response: Response): void {
    response.clearCookie(REFRESH_COOKIE, {
      httpOnly: true,
      secure: this.config.secureCookies,
      sameSite: 'strict',
      path: REFRESH_COOKIE_PATH,
    });
  }

  private requireMfa(): MfaService {
    if (!this.mfa) {
      throw new ServiceUnavailableException(
        'Autenticação não está configurada no servidor.',
      );
    }
    return this.mfa;
  }

  private async handle<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof AuthInputError || error instanceof MfaInputError) {
        throw new BadRequestException(error.message);
      }
      if (!(error instanceof AuthServiceError)) throw error;
      if (['MFA_CHALLENGE_INVALID', 'MFA_CODE_INVALID'].includes(error.code)) {
        throw new UnauthorizedException({
          code: error.code,
          message: error.message,
        });
      }
      if (error.code === 'MFA_FACTOR_NOT_FOUND') {
        throw new NotFoundException(error.message);
      }
      if (['INVALID_CREDENTIALS', 'ACCOUNT_NOT_FOUND'].includes(error.code)) {
        throw new UnauthorizedException(error.message);
      }
      if (
        [
          'EMAIL_NOT_VERIFIED',
          'ACCOUNT_DISABLED',
          'ACCOUNT_DELETE_RESTRICTED',
        ].includes(error.code)
      ) {
        throw new ForbiddenException(error.message);
      }
      if (
        ['CLOSED_BETA_INVITE_REQUIRED', 'CLOSED_BETA_INVITE_INVALID'].includes(
          error.code,
        )
      ) {
        throw new ForbiddenException({
          code: error.code,
          message: error.message,
        });
      }
      if (
        [
          'ACCOUNT_CONFLICT',
          'USERNAME_UNAVAILABLE',
          'GOOGLE_LINK_REQUIRED',
          'GOOGLE_ALREADY_LINKED',
        ].includes(error.code)
      ) {
        throw new ConflictException({
          code: error.code,
          message: error.message,
        });
      }
      if (
        [
          'VERIFICATION_RESEND_COOLDOWN',
          'VERIFICATION_RESEND_LIMIT',
          'ACCOUNT_LOCKED',
          'MFA_EMAIL_COOLDOWN',
        ].includes(error.code)
      ) {
        throw new HttpException(
          { code: error.code, message: error.message },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (
        [
          'AUTH_UNAVAILABLE',
          'EMAIL_DELIVERY_UNAVAILABLE',
          'MFA_TOTP_UNAVAILABLE',
        ].includes(error.code)
      ) {
        throw new ServiceUnavailableException(error.message);
      }
      throw new BadRequestException({
        code: error.code,
        message: error.message,
      });
    }
  }
}

function publicSession(session: AuthSessionResult) {
  return {
    user: session.user,
    accessToken: session.accessToken,
    expiresIn: session.expiresIn,
  };
}

function metadata(request: Request) {
  return {
    ...(request.ip ? { ipAddress: request.ip } : {}),
    ...(request.headers['user-agent']
      ? { userAgent: request.headers['user-agent'].slice(0, 1000) }
      : {}),
    ...(typeof request.headers.origin === 'string'
      ? { origin: request.headers.origin }
      : {}),
  };
}

function refreshCookie(request: Request): string | undefined {
  const header = request.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [name, ...valueParts] = part.trim().split('=');
    if (name === REFRESH_COOKIE) {
      return decodeURIComponent(valueParts.join('='));
    }
  }
  return undefined;
}
