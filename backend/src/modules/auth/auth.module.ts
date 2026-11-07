import { Module } from '@nestjs/common';
import { CAPTCHA_VERIFIER } from '../../core/ports/captcha-verifier.js';
import { IDENTITY_PROVIDER } from '../../core/ports/identity-provider.js';
import { HcaptchaProvider } from '../../infrastructure/captcha/hcaptcha.provider.js';
import { GoogleIdentityProvider } from '../../infrastructure/identity/google-identity.provider.js';
import { loadAuthConfig } from '../../platform/config/auth-config.js';
import { DATABASE_POOL } from '../../platform/database/database.module.js';
import { AuthContextRepository } from './auth-context.repository.js';
import { AuthController } from './auth.controller.js';

@Module({
  controllers: [AuthController],
  providers: [
    {
      provide: AuthContextRepository,
      inject: [DATABASE_POOL],
      useFactory: (
        pool: ConstructorParameters<typeof AuthContextRepository>[0],
      ) => new AuthContextRepository(pool),
    },
    {
      provide: CAPTCHA_VERIFIER,
      useFactory: () => {
        const config = loadAuthConfig();
        return config.hcaptchaSecretKey
          ? new HcaptchaProvider(config.hcaptchaSecretKey)
          : null;
      },
    },
    {
      provide: IDENTITY_PROVIDER,
      useFactory: () => {
        const config = loadAuthConfig();
        return config.googleClientId
          ? new GoogleIdentityProvider(config.googleClientId)
          : null;
      },
    },
  ],
})
export class AuthModule {}
