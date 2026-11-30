import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { PANEL_AREAS } from '../../core/admin/panel-access.js';
import { AdminController } from './admin.controller.js';
import { AdminGuard, PanelAreaOf } from './admin.guard.js';

class Routes {
  @PanelAreaOf('users')
  users() {}
  open() {}
}

const context = (account: unknown, handler: () => void) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ authAccount: account }) }),
    getHandler: () => handler,
    getClass: () => Routes,
  }) as unknown as ExecutionContext;
const guard = new AdminGuard(new Reflector());
const routes = new Routes();

describe('AdminGuard (BR-ADMIN-007)', () => {
  it('libera quem tem a área da rota', () => {
    expect(
      guard.canActivate(
        context(
          {
            role: 'ADMIN',
            status: 'ACTIVE',
            emailVerifiedAt: '2026-11-04T00:00:00.000Z',
            panelAreas: ['users'],
            mfaEnabled: true,
            sessionMfaVerified: true,
          },
          routes.users,
        ),
      ),
    ).toBe(true);
  });

  it.each([
    ['sem área no painel', { panelAreas: [] }, routes.users],
    ['sem conta na requisição', undefined, routes.users],
    ['com outra área', { panelAreas: ['support'] }, routes.users],
    ['rota sem área declarada', { panelAreas: [...PANEL_AREAS] }, routes.open],
  ])('barra %s com 403', (_name, account, handler) => {
    expect(() => guard.canActivate(context(account, handler))).toThrow(
      ForbiddenException,
    );
  });

  it('equipe sem segundo fator entra no painel: o MFA é escolha da conta (BR-AUTH-011)', () => {
    expect(
      guard.canActivate(
        context(
          {
            role: 'SUPPORT',
            status: 'ACTIVE',
            panelAreas: ['users'],
            mfaEnabled: false,
            sessionMfaVerified: false,
          },
          routes.users,
        ),
      ),
    ).toBe(true);
  });

  it('explica quando o admin ativo ainda não confirmou o e-mail', () => {
    try {
      guard.canActivate(
        context(
          {
            role: 'ADMIN',
            status: 'ACTIVE',
            emailVerifiedAt: null,
            panelAreas: [...PANEL_AREAS],
          },
          routes.users,
        ),
      );
      throw new Error('guard deveria recusar a conta');
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toEqual({
        code: 'ADMIN_EMAIL_UNVERIFIED',
        message: 'Confirme seu e-mail para acessar a administração.',
      });
    }
  });

  it('toda rota do AdminController declara a área', () => {
    const reflector = new Reflector();
    const methods = Object.getOwnPropertyNames(
      AdminController.prototype,
    ).filter((name) => name !== 'constructor');
    const missing = methods.filter(
      (name) =>
        !reflector.get(
          'panelArea',
          (AdminController.prototype as unknown as Record<string, () => void>)[
            name
          ]!,
        ),
    );
    expect(missing).toEqual([]);
  });
});
