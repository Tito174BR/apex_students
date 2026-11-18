import { Module } from '@nestjs/common';
import { AI_PROVIDER } from '../../core/ports/ai-provider.js';
import { ApexAiProvider } from '../../infrastructure/ai/apex-ai.provider.js';
import { loadAiConfig } from '../../platform/config/ai-config.js';
import { AiController } from './ai.controller.js';
import { TutorService } from './tutor.service.js';
import { ReasoningCoachService } from './reasoning-coach.service.js';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import { PlanUsageRepository } from '../plans/plan-usage.repository.js';
import { DATABASE_POOL } from '../../platform/database/database.module.js';

@Module({
  controllers: [AiController],
  providers: [
    TutorService,
    ReasoningCoachService,
    {
      provide: AuthContextRepository,
      inject: [DATABASE_POOL],
      useFactory: (
        pool: ConstructorParameters<typeof AuthContextRepository>[0],
      ) => new AuthContextRepository(pool),
    },
    {
      provide: PlanUsageRepository,
      inject: [DATABASE_POOL],
      useFactory: (
        pool: ConstructorParameters<typeof PlanUsageRepository>[0],
      ) => new PlanUsageRepository(pool),
    },
    {
      provide: AI_PROVIDER,
      useFactory: () => new ApexAiProvider(loadAiConfig()),
    },
  ],
})
export class AiModule {}
