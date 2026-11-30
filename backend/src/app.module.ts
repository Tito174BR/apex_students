import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { GLOBAL_LIMIT } from './platform/http/throttling.js';
import { ExamModule } from './modules/exam/exam.module.js';
import { AiModule } from './modules/ai/ai.module.js';
import { SessionModule } from './modules/session/session.module.js';
import { StudyModule } from './modules/study/study.module.js';
import { SystemModule } from './modules/system/system.module.js';
import { OnboardingModule } from './modules/onboarding/onboarding.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { LearningModule } from './modules/learning/learning.module.js';
import { SocialModule } from './modules/social/social.module.js';
import { DatabaseModule } from './platform/database/database.module.js';
import { SubscriptionModule } from './modules/subscription/subscription.module.js';
import { StorageModule } from './infrastructure/storage/storage.module.js';
import { ContentModule } from './modules/content/content.module.js';
import { RealtimeModule } from './modules/realtime/realtime.module.js';
import { OrganizationModule } from './modules/organization/organization.module.js';
import { AgentModule } from './modules/agent/agent.module.js';
import { FlashcardsModule } from './modules/flashcards/flashcards.module.js';
import { FeedbackModule } from './modules/feedback/feedback.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { LegalModule } from './modules/legal/legal.module.js';
import { SupportModule } from './modules/support/support.module.js';
import { JobsModule } from './modules/jobs/jobs.module.js';

@Module({
  imports: [
    ThrottlerModule.forRoot([GLOBAL_LIMIT]),
    DatabaseModule,
    StorageModule,
    JobsModule,
    SystemModule,
    ExamModule,
    StudyModule,
    SessionModule,
    AiModule,
    OnboardingModule,
    AuthModule,
    LearningModule,
    SocialModule,
    SubscriptionModule,
    ContentModule,
    RealtimeModule,
    OrganizationModule,
    AgentModule,
    FlashcardsModule,
    FeedbackModule,
    AdminModule,
    LegalModule,
    SupportModule,
  ],
  // Limite de requisições em toda a API; rotas caras ou propensas a spam apertam com @Throttle.
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
