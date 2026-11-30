import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { AuthConfig } from '../../platform/config/auth-config.js';
import { EmailVerifiedGuard } from './email-verified.guard.js';

function context(emailVerifiedAt: string | null): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ authAccount: { emailVerifiedAt } }),
    }),
  } as unknown as ExecutionContext;
}
const config = (required: boolean) =>
  ({ requireEmailVerification: required }) as AuthConfig;

describe('EmailVerifiedGuard', () => {
  it('libera todo mundo quando a verificação está desligada', () => {
    expect(
      new EmailVerifiedGuard(config(false)).canActivate(context(null)),
    ).toBe(true);
  });

  it('libera quem confirmou o e-mail', () => {
    expect(
      new EmailVerifiedGuard(config(true)).canActivate(
        context('2026-10-24T10:00:00Z'),
      ),
    ).toBe(true);
  });

  it('barra com 403 EMAIL_NOT_VERIFIED quem ainda não confirmou', () => {
    const guard = new EmailVerifiedGuard(config(true));
    expect(() => guard.canActivate(context(null))).toThrow(ForbiddenException);
    try {
      guard.canActivate(context(null));
    } catch (error) {
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        code: 'EMAIL_NOT_VERIFIED',
      });
    }
  });
});
