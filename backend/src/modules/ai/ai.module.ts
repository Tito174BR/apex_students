import { Module } from '@nestjs/common';
import { AI_PROVIDER } from '../../core/ports/ai-provider.js';
import { ApexAiProvider } from '../../infrastructure/ai/apex-ai.provider.js';
import { loadAiConfig } from '../../platform/config/ai-config.js';
import { AiController } from './ai.controller.js';
import { TutorService } from './tutor.service.js';

@Module({
  controllers: [AiController],
  providers: [
    TutorService,
    {
      provide: AI_PROVIDER,
      useFactory: () => new ApexAiProvider(loadAiConfig()),
    },
  ],
})
export class AiModule {}
