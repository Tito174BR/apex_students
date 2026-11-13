import { Module } from '@nestjs/common';
import { DATABASE_POOL } from '../../platform/database/database.module.js';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import { SocialController } from './social.controller.js';
import { SocialRepository } from './social.repository.js';

@Module({
  controllers: [SocialController],
  providers: [
    {
      provide: SocialRepository,
      inject: [DATABASE_POOL],
      useFactory: (pool: ConstructorParameters<typeof SocialRepository>[0]) =>
        new SocialRepository(pool),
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
export class SocialModule {}
