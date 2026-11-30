import { Module } from '@nestjs/common';
import type { Sequelize } from 'sequelize';
import { PostgresFlashcardRepository } from '../../infrastructure/learning/postgres-flashcard.repository.js';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { AuthModule } from '../auth/auth.module.js';
import { FlashcardsController } from './flashcards.controller.js';
import { FlashcardsService } from './flashcards.service.js';

@Module({
  imports: [AuthModule],
  controllers: [FlashcardsController],
  providers: [
    {
      provide: FlashcardsService,
      // Sem banco as rotas respondem 503.
      useFactory: (sequelize: Sequelize | null) =>
        new FlashcardsService(
          sequelize
            ? new PostgresFlashcardRepository(new RlsDatabaseContext(sequelize))
            : null,
        ),
      inject: [DATABASE_SEQUELIZE],
    },
  ],
})
export class FlashcardsModule {}
