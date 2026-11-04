import { Module } from '@nestjs/common';
import { ExamModule } from './modules/exam/exam.module.js';
import { SessionModule } from './modules/session/session.module.js';
import { StudyModule } from './modules/study/study.module.js';
import { SystemModule } from './modules/system/system.module.js';

@Module({
  imports: [SystemModule, ExamModule, StudyModule, SessionModule],
})
export class AppModule {}
