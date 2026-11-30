import { Module } from '@nestjs/common';
import type { Sequelize } from 'sequelize';
import { PostgresStudyPlanRepository } from '../../infrastructure/study/postgres-study-plan.repository.js';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { AuthModule } from '../auth/auth.module.js';
import { StudyPlanController } from './study-plan.controller.js';
import { StudyPlanService } from './study-plan.service.js';
import { StudyController } from './study.controller.js';

@Module({
  imports: [AuthModule],
  controllers: [StudyController, StudyPlanController],
  providers: [
    {
      provide: StudyPlanService,
      // Sem banco (testes de rota stateless) as rotas do plano respondem 503.
      useFactory: (sequelize: Sequelize | null) =>
        new StudyPlanService(
          sequelize
            ? new PostgresStudyPlanRepository(new RlsDatabaseContext(sequelize))
            : null,
        ),
      inject: [DATABASE_SEQUELIZE],
    },
  ],
})
export class StudyModule {}
