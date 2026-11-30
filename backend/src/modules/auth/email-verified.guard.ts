import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { canUseVerifiedFeatures } from '../../core/identity/email-verification.js';
import {
  AUTH_CONFIG,
  type AuthConfig,
} from '../../platform/config/auth-config.js';
import type { AuthenticatedRequest } from './auth.guard.js';

/**
 * Tutor de IA e escrita no social exigem e-mail confirmado quando a verificação
 * está ligada (BR-AUTH-001). Roda depois do `AuthGuard`, que põe a conta na requisição.
 */
@Injectable()
export class EmailVerifiedGuard implements CanActivate {
  constructor(@Inject(AUTH_CONFIG) private readonly config: AuthConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const allowed = canUseVerifiedFeatures({
      required: this.config.requireEmailVerification,
      emailVerifiedAt: request.authAccount?.emailVerifiedAt ?? null,
    });
    if (!allowed) {
      throw new ForbiddenException({
        code: 'EMAIL_NOT_VERIFIED',
        message:
          'Confirme seu e-mail para usar o tutor de IA e participar da comunidade. Procure o link na sua caixa de entrada ou peça um novo.',
      });
    }
    return true;
  }
}
