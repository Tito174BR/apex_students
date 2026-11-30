import { Module } from '@nestjs/common';
import { AI_PROVIDER, type AiProvider } from '../../core/ports/ai-provider.js';
import { AiProviderRouter } from '../../infrastructure/ai/ai-provider.router.js';
import { loadAiConfig } from '../../platform/config/ai-config.js';
import { AiController } from './ai.controller.js';
import { TutorService } from './tutor.service.js';
import type { Sequelize } from 'sequelize';
import { AuthModule } from '../auth/auth.module.js';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresTutorConversationRepository } from '../../infrastructure/ai/postgres-tutor-conversation.repository.js';
import { TUTOR_CONVERSATION_REPOSITORY } from '../../core/ports/tutor-conversation-repository.js';
import type { TutorConversationRepository } from '../../core/ports/tutor-conversation-repository.js';
import { PersistentTutorService } from './persistent-tutor.service.js';
import { PersistentTutorController } from './persistent-tutor.controller.js';
import { TutorAttachmentService } from './tutor-attachment.service.js';
import type { ApexRagClient } from '../../infrastructure/ai/apex-rag.client.js';
import { ContentModule } from '../content/content.module.js';
import { OrganizationModule } from '../organization/organization.module.js';
import { AgentModule, APEX_RAG_CLIENT } from '../agent/agent.module.js';
import { AgentDocumentService } from '../agent/agent-document.service.js';
import {
  AGENT_MEMORY_REPOSITORY,
  type AgentMemoryRepository,
} from '../../core/ports/agent-memory-repository.js';
import { AI_USAGE_REPOSITORY } from '../../core/ports/ai-usage-repository.js';
import { PostgresAiUsageRepository } from '../../infrastructure/ai/postgres-ai-usage.repository.js';
import { AiUsageService } from './ai-usage.service.js';
import { AiModelService } from './ai-model.service.js';
import { AiUsageController } from './ai-usage.controller.js';
import { QUESTION_HEARTS_REPOSITORY } from '../../core/ports/question-hearts-repository.js';
import { PostgresQuestionHeartsRepository } from '../../infrastructure/ai/postgres-question-hearts.repository.js';
import { QuestionHeartsService } from './question-hearts.service.js';
import { QuestionHeartsController } from './question-hearts.controller.js';
import { PostgresPersonalTopicRepository } from '../../infrastructure/learning/postgres-personal-topic.repository.js';
import { PostgresStudyPlanRepository } from '../../infrastructure/study/postgres-study-plan.repository.js';
import { PostgresStudentLearningRepository } from '../../infrastructure/learning/postgres-student-learning.repository.js';
import { StudentLearningService } from '../learning/student-learning.service.js';
import { TutorContextService } from './tutor-context.service.js';
import { ReasoningCoachService } from './reasoning-coach.service.js';
import { ReasoningCoachController } from './reasoning-coach.controller.js';

@Module({
  imports: [AuthModule, ContentModule, OrganizationModule, AgentModule],
  controllers: [
    AiController,
    PersistentTutorController,
    AiUsageController,
    QuestionHeartsController,
    ReasoningCoachController,
  ],
  providers: [
    TutorService,
    AiUsageService,
    AiModelService,
    QuestionHeartsService,
    ReasoningCoachService,
    {
      // BR-AI-015: sem apex-rag configurado, PDF e DOCX ficam indisponíveis; TXT, MD e foto seguem.
      provide: TutorAttachmentService,
      useFactory: (
        rag: ApexRagClient | null,
        provider: AiProvider,
        usage: AiUsageService,
      ) => new TutorAttachmentService(rag, provider, usage),
      inject: [APEX_RAG_CLIENT, AI_PROVIDER, AiUsageService],
    },
    {
      provide: QUESTION_HEARTS_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresQuestionHeartsRepository(
              new RlsDatabaseContext(sequelize),
            )
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: AI_USAGE_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresAiUsageRepository(new RlsDatabaseContext(sequelize))
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: TUTOR_CONVERSATION_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresTutorConversationRepository(
              new RlsDatabaseContext(sequelize),
            )
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: PersistentTutorService,
      useFactory: (
        repository: TutorConversationRepository | null,
        tutor: TutorService,
        usage: AiUsageService,
        documents: AgentDocumentService,
        memories: AgentMemoryRepository | null,
        sequelize: Sequelize | null,
        context: TutorContextService,
      ) =>
        new PersistentTutorService(
          repository,
          tutor,
          usage,
          documents,
          memories,
          // Lido aqui, e não pelo LearningModule, porque ele já importa este módulo.
          sequelize
            ? new PostgresPersonalTopicRepository(
                new RlsDatabaseContext(sequelize),
              )
            : null,
          context,
        ),
      inject: [
        TUTOR_CONVERSATION_REPOSITORY,
        TutorService,
        AiUsageService,
        AgentDocumentService,
        AGENT_MEMORY_REPOSITORY,
        DATABASE_SEQUELIZE,
        TutorContextService,
      ],
    },
    {
      // BR-AI-014: contexto do tutor lido do plano e do aprendizado do estudante (RLS do dono).
      // Montado aqui, e não injetado do LearningModule, porque ele já importa este módulo.
      provide: TutorContextService,
      useFactory: (sequelize: Sequelize | null) =>
        new TutorContextService(
          sequelize
            ? new PostgresStudyPlanRepository(new RlsDatabaseContext(sequelize))
            : null,
          sequelize
            ? new StudentLearningService(
                new PostgresStudentLearningRepository(
                  new RlsDatabaseContext(sequelize),
                ),
              )
            : null,
        ),
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: AI_PROVIDER,
      useFactory: () => AiProviderRouter.fromConfig(loadAiConfig()),
    },
  ],
  exports: [AI_PROVIDER, AiUsageService, QuestionHeartsService],
})
export class AiModule {}
