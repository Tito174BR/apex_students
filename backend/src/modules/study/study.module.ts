import { Module } from '@nestjs/common';
import { DATABASE_POOL } from '../../platform/database/database.module.js';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import { StudyController } from './study.controller.js';
import { StudyDecisionRepository } from './study-decision.repository.js';
import { MisconceptionRepository } from './misconception.repository.js';

@Module({
  controllers: [StudyController],
  providers: [
    {
      provide: StudyDecisionRepository,
      inject: [DATABASE_POOL],
      useFactory: (
        pool: ConstructorParameters<typeof StudyDecisionRepository>[0],
      ) => new StudyDecisionRepository(pool),
    },
    {
      provide: AuthContextRepository,
      inject: [DATABASE_POOL],
      useFactory: (
        pool: ConstructorParameters<typeof AuthContextRepository>[0],
      ) => new AuthContextRepository(pool),
    },
    {
      provide: MisconceptionRepository,
      inject: [DATABASE_POOL],
      useFactory: (
        pool: ConstructorParameters<typeof MisconceptionRepository>[0],
      ) => new MisconceptionRepository(pool),
    },
  ],
})
export class StudyModule {}
