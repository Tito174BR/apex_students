import { Controller, Inject, Post, UseGuards } from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import {
  TOKEN_SERVICE,
  type TokenService,
} from '../../core/ports/token-service.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { CurrentSessionId } from '../auth/current-session-id.decorator.js';

@Controller('users/me/realtime-ticket')
@UseGuards(AuthGuard)
export class RealtimeController {
  constructor(@Inject(TOKEN_SERVICE) private readonly tokens: TokenService) {}

  @Post()
  create(
    @CurrentAccount() account: AuthAccount,
    @CurrentSessionId() sessionId: string,
  ) {
    return {
      ticket: this.tokens.signRealtimeTicket({
        sub: account.id,
        sid: sessionId,
        role: account.role,
      }),
      protocol: 'kairya.realtime.v1',
      path: '/api/v1/realtime',
    };
  }
}
