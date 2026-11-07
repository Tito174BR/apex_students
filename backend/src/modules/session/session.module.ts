import { Module } from '@nestjs/common';
import { DATABASE_POOL } from '../../platform/database/database.module.js';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import { SessionController } from './session.controller.js';
import { SessionRepository } from './session.repository.js';

@Module({
  controllers: [SessionController],
  providers: [
    {
      provide: SessionRepository,
      inject: [DATABASE_POOL],
      useFactory: (pool: ConstructorParameters<typeof SessionRepository>[0]) =>
        new SessionRepository(pool),
    },
    {
      provide: AuthContextRepository,
      inject: [DATABASE_POOL],
      useFactory: (
        pool: ConstructorParameters<typeof AuthContextRepository>[0],
      ) => new AuthContextRepository(pool),
    },
  ],
})
export class SessionModule {}
