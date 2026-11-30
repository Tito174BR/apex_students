import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PanelArea } from '../../core/admin/panel-access.js';
import type { AuthenticatedRequest } from '../auth/auth.guard.js';

const PANEL_AREA = 'panelArea';

/** Área do painel que a rota exige (BR-ADMIN-007). Rota sem área fica fechada. */
export const PanelAreaOf = (area: PanelArea) => SetMetadata(PANEL_AREA, area);

/** Roda depois do `AuthGuard`: passa quem tem a área da rota (ADMIN ativa tem todas). */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const account = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>().authAccount;
    if (
      account?.role === 'ADMIN' &&
      account.status === 'ACTIVE' &&
      account.emailVerifiedAt === null
    ) {
      throw new ForbiddenException({
        code: 'ADMIN_EMAIL_UNVERIFIED',
        message: 'Confirme seu e-mail para acessar a administração.',
      });
    }
    const area = this.reflector.getAllAndOverride<PanelArea | undefined>(
      PANEL_AREA,
      [context.getHandler(), context.getClass()],
    );
    if (!account?.panelAreas.length) {
      throw new ForbiddenException({
        code: 'ADMIN_ONLY',
        message: 'Acesso restrito à administração.',
      });
    }
    // MFA é escolha da conta (BR-AUTH-011): quem ativou já passou pelo AuthGuard com o fator.
    if (!area || !account.panelAreas.includes(area)) {
      throw new ForbiddenException({
        code: 'PANEL_AREA_DENIED',
        message: 'Sua conta não tem acesso a esta área do painel.',
      });
    }
    return true;
  }
}
