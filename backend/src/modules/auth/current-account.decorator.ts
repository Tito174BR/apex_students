import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { AuthenticatedRequest } from './auth.guard.js';

export const CurrentAccount = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthAccount =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().authAccount,
);
