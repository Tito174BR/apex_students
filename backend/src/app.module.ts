import { Module } from '@nestjs/common';
import { ExamModule } from './modules/exam/exam.module.js';
import { AiModule } from './modules/ai/ai.module.js';
import { SessionModule } from './modules/session/session.module.js';
import { StudyModule } from './modules/study/study.module.js';
import { SystemModule } from './modules/system/system.module.js';
import { OnboardingModule } from './modules/onboarding/onboarding.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { PlansModule } from './modules/plans/plans.module.js';
import { JobsModule } from './platform/jobs/jobs.module.js';
import { SocialModule } from './modules/social/social.module.js';
import { DatabaseModule } from './platform/database/database.module.js';

@Module({
  imports: [
    DatabaseModule,
    SystemModule,
    ExamModule,
    StudyModule,
    SessionModule,
    AiModule,
    OnboardingModule,
    AuthModule,
    PlansModule,
    JobsModule,
    SocialModule,
  ],
})
export class AppModule {}
