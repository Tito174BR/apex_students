import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type {
  AuthAccount,
  AuthRepository,
} from '../../core/ports/auth-repository.js';
import type { TokenService } from '../../core/ports/token-service.js';
import { AuthGuard, OpenWhenClosedBetaLocked } from './auth.guard.js';

class Routes {
  blocked() {}
  @OpenWhenClosedBetaLocked()
  open() {}
}

function run(
  handler: keyof Routes,
  account: Partial<AuthAccount> & { sessionMfaVerified?: boolean },
) {
  const guard = new AuthGuard(
    new Reflector(),
    {
      verifyAccessToken: () => ({ sub: 'u1', sid: 's1' }),
    } as unknown as TokenService,
    {
      findByActiveSessionForUser: vi.fn().mockResolvedValue({
        status: 'ACTIVE',
        panelAreas: [],
        mfaEnabled: false,
        sessionMfaVerified: false,
        ...account,
      }),
    } as unknown as AuthRepository,
  );
  const request = { headers: { authorization: 'Bearer token' } };
  return guard.canActivate({
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => Routes.prototype[handler],
    getClass: () => Routes,
  } as unknown as ExecutionContext);
}

describe('AuthGuard e o portão do closed beta (BR-BETA-006)', () => {
  it('barra a conta sem convite com código próprio', async () => {
    await expect(
      run('blocked', { closedBetaLocked: true }),
    ).rejects.toMatchObject({
      response: { code: 'CLOSED_BETA_INVITE_REQUIRED' },
    });
  });

  it('deixa a conta barrada só nas rotas marcadas e libera quem não está barrado', async () => {
    await expect(run('open', { closedBetaLocked: true })).resolves.toBe(true);
    await expect(run('blocked', { closedBetaLocked: false })).resolves.toBe(
      true,
    );
  });
});

describe('AuthGuard e o segundo fator (ADR-013)', () => {
  const staff = { panelAreas: ['users'] as AuthAccount['panelAreas'] };

  it('equipe sem fator usa o app do aluno: o MFA da equipe é cobrado só no painel', async () => {
    await expect(run('blocked', { ...staff })).resolves.toBe(true);
  });

  it('sessão sem segundo fator de conta com fator precisa entrar de novo', async () => {
    await expect(run('blocked', { mfaEnabled: true })).rejects.toMatchObject({
      response: { code: 'MFA_REQUIRED' },
    });
  });

  it('sessão verificada passa; aluno sem fator passa sem MFA', async () => {
    await expect(
      run('blocked', { ...staff, mfaEnabled: true, sessionMfaVerified: true }),
    ).resolves.toBe(true);
    await expect(run('blocked', {})).resolves.toBe(true);
  });
});
