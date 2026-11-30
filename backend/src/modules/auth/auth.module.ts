import { Module } from '@nestjs/common';
import type { Sequelize } from 'sequelize';
import {
  ACCOUNT_NOTIFIER,
  type AccountNotifier,
} from '../../core/ports/account-notifier.js';
import {
  AUTH_REPOSITORY,
  type AuthRepository,
} from '../../core/ports/auth-repository.js';
import { CAPTCHA_VERIFIER } from '../../core/ports/captcha-verifier.js';
import { IDENTITY_PROVIDER } from '../../core/ports/identity-provider.js';
import {
  PASSWORD_HASHER,
  type PasswordHasher,
} from '../../core/ports/password-hasher.js';
import {
  TOKEN_SERVICE,
  type TokenService,
} from '../../core/ports/token-service.js';
import { HcaptchaProvider } from '../../infrastructure/captcha/hcaptcha.provider.js';
import { GoogleIdentityProvider } from '../../infrastructure/identity/google-identity.provider.js';
import { PostgresAuthRepository } from '../../infrastructure/identity/postgres-auth.repository.js';
import { Argon2PasswordHasher } from '../../infrastructure/security/argon2-password-hasher.js';
import { JwtTokenService } from '../../infrastructure/security/jwt-token.service.js';
import {
  AUTH_CONFIG,
  loadAuthConfig,
  type AuthConfig,
} from '../../platform/config/auth-config.js';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { ModuleRef } from '@nestjs/core';
import {
  ACCOUNT_DELETION_HOOK,
  type AccountDeletionHook,
} from '../../core/ports/account-deletion-hook.js';
import { BillingService } from '../subscription/billing.service.js';
import { AgentAccountCleanup } from '../agent/agent-account-cleanup.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { EmailVerifiedGuard } from './email-verified.guard.js';
import {
  EMAIL_CONFIG,
  loadEmailConfig,
  type EmailConfig,
} from '../../platform/config/email-config.js';
import { SmtpAccountNotifier } from '../../infrastructure/email/smtp-account-notifier.js';
import { AuthService } from './auth.service.js';
import { MfaService } from './mfa.service.js';
import { PostgresMfaRepository } from '../../infrastructure/identity/postgres-mfa.repository.js';
import { AesSecretBox } from '../../infrastructure/security/aes-secret-box.js';
import { SimpleWebAuthnPasskeyVerifier } from '../../infrastructure/security/simple-webauthn-passkey-verifier.js';
import { AuthSessionMaintenance } from './auth-session-maintenance.js';
import { SocialService } from '../social/social.service.js';

@Module({
  controllers: [AuthController],
  providers: [
    { provide: AUTH_CONFIG, useFactory: () => loadAuthConfig() },
    {
      provide: CAPTCHA_VERIFIER,
      useFactory: (config: AuthConfig) =>
        config.hcaptchaSecretKey
          ? new HcaptchaProvider(config.hcaptchaSecretKey)
          : null,
      inject: [AUTH_CONFIG],
    },
    {
      provide: IDENTITY_PROVIDER,
      useFactory: (config: AuthConfig) =>
        config.googleClientId
          ? new GoogleIdentityProvider(config.googleClientId)
          : null,
      inject: [AUTH_CONFIG],
    },
    {
      provide: PASSWORD_HASHER,
      useFactory: () => new Argon2PasswordHasher(),
    },
    {
      provide: TOKEN_SERVICE,
      useFactory: (config: AuthConfig) =>
        config.jwtSecret
          ? new JwtTokenService({
              secret: config.jwtSecret,
              issuer: config.jwtIssuer,
              audience: config.jwtAudience,
              accessTokenTtlSeconds: config.accessTokenTtlSeconds,
              googleOnboardingTtlSeconds: config.googleOnboardingTtlSeconds,
              realtimeTicketTtlSeconds: config.realtimeTicketTtlSeconds,
            })
          : null,
      inject: [AUTH_CONFIG],
    },
    {
      provide: AUTH_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresAuthRepository(new RlsDatabaseContext(sequelize))
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    { provide: EMAIL_CONFIG, useFactory: () => loadEmailConfig() },
    {
      // Cancela a assinatura antes de excluir a conta. O módulo de assinatura já
      // depende deste, então o serviço é buscado só na hora de usar (sem ciclo).
      provide: ACCOUNT_DELETION_HOOK,
      useFactory: (moduleRef: ModuleRef): AccountDeletionHook => ({
        // Ordem: cancelar a assinatura (reversível no serviço) e depois apagar os
        // documentos; só então o banco é apagado.
        beforeDelete: async (account) => {
          await moduleRef
            .get(BillingService, { strict: false })
            .cancelForDeletion(account);
          await moduleRef
            .get(AgentAccountCleanup, { strict: false })
            .beforeDelete(account);
          await moduleRef
            .get(SocialService, { strict: false })
            .removeProfileImages(account);
        },
      }),
      inject: [ModuleRef],
    },
    {
      // Sem SMTP configurado não há notificador: a verificação de e-mail não liga.
      provide: ACCOUNT_NOTIFIER,
      useFactory: async (
        config: EmailConfig,
      ): Promise<AccountNotifier | null> => {
        if (!config.smtp) return null;
        const notifier = new SmtpAccountNotifier(config);
        if (config.smtp.verifyOnStart) await notifier.verifyConnection();
        return notifier;
      },
      inject: [EMAIL_CONFIG],
    },
    {
      // Sem banco ou sem JWT não há login, logo nem segundo fator.
      provide: MfaService,
      useFactory: (
        sequelize: Sequelize | null,
        repository: AuthRepository | null,
        tokenService: TokenService | null,
        notifier: AccountNotifier | null,
        config: AuthConfig,
      ) =>
        sequelize && repository && tokenService
          ? new MfaService(
              new PostgresMfaRepository(new RlsDatabaseContext(sequelize)),
              repository,
              tokenService,
              new SimpleWebAuthnPasskeyVerifier(),
              config.mfaEncryptionKey
                ? new AesSecretBox(config.mfaEncryptionKey)
                : null,
              notifier,
              config.webauthnOrigins,
            )
          : null,
      inject: [
        DATABASE_SEQUELIZE,
        AUTH_REPOSITORY,
        TOKEN_SERVICE,
        ACCOUNT_NOTIFIER,
        AUTH_CONFIG,
      ],
    },
    {
      provide: AuthService,
      useFactory: (
        repository: AuthRepository | null,
        passwordHasher: PasswordHasher,
        tokenService: TokenService | null,
        notifier: AccountNotifier | null,
        config: AuthConfig,
        deletionHook: AccountDeletionHook,
        mfa: MfaService | null,
      ) =>
        new AuthService(
          repository,
          passwordHasher,
          tokenService,
          notifier,
          config,
          [deletionHook],
          mfa,
        ),
      inject: [
        AUTH_REPOSITORY,
        PASSWORD_HASHER,
        TOKEN_SERVICE,
        ACCOUNT_NOTIFIER,
        AUTH_CONFIG,
        ACCOUNT_DELETION_HOOK,
        MfaService,
      ],
    },
    {
      provide: AuthSessionMaintenance,
      useFactory: (repository: AuthRepository | null) =>
        new AuthSessionMaintenance(repository),
      inject: [AUTH_REPOSITORY],
    },
    AuthGuard,
    EmailVerifiedGuard,
  ],
  exports: [
    ACCOUNT_NOTIFIER,
    AUTH_REPOSITORY,
    TOKEN_SERVICE,
    AUTH_CONFIG,
    AuthGuard,
    EmailVerifiedGuard,
  ],
})
export class AuthModule {}
