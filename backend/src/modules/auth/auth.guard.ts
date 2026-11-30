import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  AUTH_REPOSITORY,
  type AuthRepository,
  type SessionAccount,
} from '../../core/ports/auth-repository.js';
import { sessionAccess } from '../../core/identity/mfa.js';
import { mfaSkipped } from '../../platform/config/auth-config.js';
import {
  TOKEN_SERVICE,
  type TokenService,
} from '../../core/ports/token-service.js';

export interface AuthenticatedRequest extends Request {
  authAccount: SessionAccount;
  authSessionId: string;
}

const OPEN_WHEN_CLOSED_BETA_LOCKED = 'openWhenClosedBetaLocked';

/** Rota que a conta barrada pelo portão do closed beta ainda usa (ver a tela, excluir a conta). */
export const OpenWhenClosedBetaLocked = () =>
  SetMetadata(OPEN_WHEN_CLOSED_BETA_LOCKED, true);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(TOKEN_SERVICE) private readonly tokens: TokenService | null,
    @Inject(AUTH_REPOSITORY)
    private readonly repository: AuthRepository | null,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.tokens || !this.repository) throw new UnauthorizedException();
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;
    if (!authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException();
    }

    try {
      const claims = this.tokens.verifyAccessToken(authorization.slice(7));
      const account = await this.repository.findByActiveSessionForUser(
        claims.sub,
        claims.sid,
      );
      if (!account || account.status !== 'ACTIVE') {
        throw new UnauthorizedException();
      }
      if (
        account.closedBetaLocked &&
        !this.reflector.getAllAndOverride<boolean>(
          OPEN_WHEN_CLOSED_BETA_LOCKED,
          [context.getHandler(), context.getClass()],
        )
      ) {
        throw new ForbiddenException({
          code: 'CLOSED_BETA_INVITE_REQUIRED',
          message: 'O APEX está em closed beta: o acesso é só por convite.',
        });
      }
      // MFA é escolha da conta (BR-AUTH-011): só quem ativou precisa da sessão verificada.
      // Em dev o MFA é dispensado também para sessões abertas antes da dispensa.
      if (!mfaSkipped() && sessionAccess(account) === 'REAUTH') {
        throw new UnauthorizedException({
          code: 'MFA_REQUIRED',
          message: 'Entre de novo confirmando o segundo fator.',
        });
      }
      request.authAccount = account;
      request.authSessionId = claims.sid;
      return true;
    } catch (error) {
      if (
        error instanceof UnauthorizedException ||
        error instanceof ForbiddenException
      )
        throw error;
      throw new UnauthorizedException();
    }
  }
}
