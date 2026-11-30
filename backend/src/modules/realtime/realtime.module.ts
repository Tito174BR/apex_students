import { Global, Module } from '@nestjs/common';
import type { AuthRepository } from '../../core/ports/auth-repository.js';
import { AUTH_REPOSITORY } from '../../core/ports/auth-repository.js';
import { REALTIME_PUBLISHER } from '../../core/ports/realtime-publisher.js';
import type { TokenService } from '../../core/ports/token-service.js';
import { TOKEN_SERVICE } from '../../core/ports/token-service.js';
import { AuthModule } from '../auth/auth.module.js';
import { RealtimeController } from './realtime.controller.js';
import { RealtimeHub } from './realtime-hub.js';

@Global()
@Module({
  imports: [AuthModule],
  controllers: [RealtimeController],
  providers: [
    {
      provide: RealtimeHub,
      useFactory: (
        tokens: TokenService | null,
        accounts: AuthRepository | null,
      ) => new RealtimeHub(tokens, accounts),
      inject: [TOKEN_SERVICE, AUTH_REPOSITORY],
    },
    { provide: REALTIME_PUBLISHER, useExisting: RealtimeHub },
  ],
  exports: [RealtimeHub, REALTIME_PUBLISHER],
})
export class RealtimeModule {}
