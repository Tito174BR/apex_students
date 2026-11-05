import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Inject,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  CAPTCHA_VERIFIER,
  type CaptchaVerifier,
} from '../../core/ports/captcha-verifier.js';
import {
  IDENTITY_PROVIDER,
  type IdentityProvider,
} from '../../core/ports/identity-provider.js';

interface CaptchaVerifyBody {
  token?: unknown;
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
  ) {}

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
  async loginWithGoogle(@Body() body: GoogleLoginBody) {
    if (!this.identityProvider) {
      throw new ServiceUnavailableException(
        'Login com Google não está configurado. Defina GOOGLE_CLIENT_ID no backend.',
      );
    }
    if (typeof body.credential !== 'string' || !body.credential.trim()) {
      throw new BadRequestException('credential is required');
    }

    try {
      const identity = await this.identityProvider.verify(body.credential);
      return {
        email: identity.email,
        emailVerified: identity.emailVerified,
        name: identity.name,
        pictureUrl: identity.pictureUrl,
      };
    } catch {
      throw new BadGatewayException(
        'Não foi possível verificar as credenciais do Google',
      );
    }
  }
}
