import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { LearningAssistService } from './learning-assist.service.js';
import { LearningController } from './learning.controller.js';
import { DiagnosticQuestionService } from './diagnostic-question.service.js';
import type { Sequelize } from 'sequelize';
import { AuthModule } from '../auth/auth.module.js';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresStudentLearningRepository } from '../../infrastructure/learning/postgres-student-learning.repository.js';
import { STUDENT_LEARNING_REPOSITORY } from '../../core/ports/student-learning-repository.js';
import { StudentLearningController } from './student-learning.controller.js';
import { StudentLearningService } from './student-learning.service.js';
import { PostgresPredictionModelRepository } from '../../infrastructure/learning/postgres-prediction-model.repository.js';
import type { RealtimePublisher } from '../../core/ports/realtime-publisher.js';
import { REALTIME_PUBLISHER } from '../../core/ports/realtime-publisher.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { ContentModule } from '../content/content.module.js';
import { AgentModule, APEX_RAG_CLIENT } from '../agent/agent.module.js';
import { AgentDocumentService } from '../agent/agent-document.service.js';
import { OrganizationModule } from '../organization/organization.module.js';
import {
  ORGANIZATION_REPOSITORY,
  type OrganizationRepository,
} from '../../core/ports/organization-repository.js';
import { PersonalStudyMaterialService } from './personal-study-material.service.js';
import { ImportSubjectReader } from './import-subject-reader.js';
import { StudyTimeService } from './study-time.service.js';
import { StudyTimeController } from './study-time.controller.js';
import { StudyGuideService } from './study-guide.service.js';
import { StudyGuideController } from './study-guide.controller.js';
import {
  RecommendationAdminController,
  RecommendationController,
} from './recommendation.controller.js';
import { RecommendationService } from './recommendation.service.js';
import { PostgresRecommendationRepository } from '../../infrastructure/learning/postgres-recommendation.repository.js';
import { AdminGuard } from '../admin/admin.guard.js';
import { PostgresSharedStudyRepository } from '../../infrastructure/learning/postgres-shared-study.repository.js';
import { PostgresStudyQuizRepository } from '../../infrastructure/learning/postgres-study-quiz.repository.js';
import { PostgresFeedbackRepository } from '../../infrastructure/feedback/postgres-feedback.repository.js';
import { QuestionHeartsService } from '../ai/question-hearts.service.js';
import {
  KNOWLEDGE_REPOSITORY,
  type KnowledgeRepository,
} from '../../core/ports/knowledge-repository.js';
import { PostgresStudyTimeRepository } from '../../infrastructure/learning/postgres-study-time.repository.js';
import { AgentDocumentImportController } from './agent-document-import.controller.js';
import type { ApexRagClient } from '../../infrastructure/ai/apex-rag.client.js';
import { PostgresContentImportRepository } from '../../infrastructure/learning/postgres-content-import.repository.js';
import {
  CONTENT_IMPORT_REPOSITORY,
  type ContentImportRepository,
} from '../../core/ports/content-import-repository.js';
import { ContentImportController } from './content-import.controller.js';
import { ContentImportService } from './content-import.service.js';
import { PersonalTopicController } from './personal-topic.controller.js';
import { PersonalTopicService } from './personal-topic.service.js';
import { PostgresStudyPlanRepository } from '../../infrastructure/study/postgres-study-plan.repository.js';
import { PostgresPersonalTopicRepository } from '../../infrastructure/learning/postgres-personal-topic.repository.js';
import {
  PERSONAL_TOPIC_REPOSITORY,
  type PersonalTopicRepository,
} from '../../core/ports/personal-topic-repository.js';
import {
  WEB_RESEARCHER,
  type WebResearcher,
} from '../../core/ports/web-researcher.js';
import { FirecrawlResearcher } from '../../infrastructure/research/firecrawl-researcher.js';
import { loadResearchConfig } from '../../platform/config/research-config.js';
import { AiWebResearcher } from '../../infrastructure/research/ai-web-researcher.js';
import { AI_PROVIDER, type AiProvider } from '../../core/ports/ai-provider.js';
import {
  OBJECT_STORAGE,
  type ObjectStorage,
} from '../../core/ports/object-storage.js';
import { AiUsageService } from '../ai/ai-usage.service.js';
import { StudySessionController } from './study-session.controller.js';
import { StudySessionService } from './study-session.service.js';
import { PostgresStudySessionRepository } from '../../infrastructure/learning/postgres-study-session.repository.js';
import {
  STUDY_SESSION_REPOSITORY,
  type StudySessionRepository,
} from '../../core/ports/study-session-repository.js';

@Module({
  imports: [
    AiModule,
    AuthModule,
    RealtimeModule,
    ContentModule,
    AgentModule,
    OrganizationModule,
  ],
  controllers: [
    LearningController,
    StudentLearningController,
    ContentImportController,
    PersonalTopicController,
    AgentDocumentImportController,
    StudyTimeController,
    StudyGuideController,
    RecommendationController,
    RecommendationAdminController,
    StudySessionController,
  ],
  providers: [
    AdminGuard,
    {
      provide: STUDY_SESSION_REPOSITORY,
      useFactory: (
        sequelize: Sequelize | null,
      ): StudySessionRepository | null =>
        sequelize
          ? new PostgresStudySessionRepository(
              new RlsDatabaseContext(sequelize),
            )
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: StudySessionService,
      useFactory: (repository: StudySessionRepository | null) =>
        new StudySessionService(repository),
      inject: [STUDY_SESSION_REPOSITORY],
    },
    {
      provide: RecommendationService,
      useFactory: (
        sequelize: Sequelize | null,
        researcher: WebResearcher | null,
      ) => {
        const database = sequelize ? new RlsDatabaseContext(sequelize) : null;
        return new RecommendationService(
          database
            ? new PostgresRecommendationRepository(
                database,
                loadResearchConfig()?.monthlySearches ?? null,
              )
            : null,
          database ? new PostgresSharedStudyRepository(database) : null,
          researcher,
        );
      },
      inject: [DATABASE_SEQUELIZE, WEB_RESEARCHER],
    },
    LearningAssistService,
    DiagnosticQuestionService,
    {
      provide: StudyGuideService,
      useFactory: (
        sequelize: Sequelize | null,
        provider: AiProvider,
        usage: AiUsageService,
        hearts: QuestionHeartsService,
        personal: PersonalStudyMaterialService,
        knowledge: KnowledgeRepository | null,
        studyTime: StudyTimeService,
        storage: ObjectStorage | null,
      ) => {
        const database = sequelize ? new RlsDatabaseContext(sequelize) : null;
        return new StudyGuideService(
          database ? new PostgresStudyQuizRepository(database) : null,
          provider,
          usage,
          hearts,
          personal,
          knowledge,
          database ? new PostgresFeedbackRepository(database) : null,
          studyTime,
          storage,
          database ? new PostgresSharedStudyRepository(database) : null,
        );
      },
      inject: [
        DATABASE_SEQUELIZE,
        AI_PROVIDER,
        AiUsageService,
        QuestionHeartsService,
        PersonalStudyMaterialService,
        KNOWLEDGE_REPOSITORY,
        StudyTimeService,
        OBJECT_STORAGE,
      ],
    },
    {
      provide: StudyTimeService,
      useFactory: (sequelize: Sequelize | null) =>
        new StudyTimeService(
          sequelize
            ? new PostgresStudyTimeRepository(new RlsDatabaseContext(sequelize))
            : null,
        ),
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: PersonalStudyMaterialService,
      useFactory: (
        topics: PersonalTopicRepository | null,
        imports: ContentImportRepository | null,
        organizations: OrganizationRepository | null,
        documents: AgentDocumentService,
      ) =>
        new PersonalStudyMaterialService(
          topics,
          imports,
          organizations,
          documents,
        ),
      inject: [
        PERSONAL_TOPIC_REPOSITORY,
        CONTENT_IMPORT_REPOSITORY,
        ORGANIZATION_REPOSITORY,
        AgentDocumentService,
      ],
    },
    {
      provide: STUDENT_LEARNING_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresStudentLearningRepository(
              new RlsDatabaseContext(sequelize),
            )
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: StudentLearningService,
      useFactory: (
        repository: PostgresStudentLearningRepository | null,
        realtime: RealtimePublisher | null,
        sequelize: Sequelize | null,
      ) =>
        new StudentLearningService(
          repository,
          realtime,
          sequelize
            ? new PostgresPredictionModelRepository(
                new RlsDatabaseContext(sequelize),
              )
            : null,
          sequelize
            ? new PostgresStudyPlanRepository(new RlsDatabaseContext(sequelize))
            : null,
        ),
      inject: [
        STUDENT_LEARNING_REPOSITORY,
        REALTIME_PUBLISHER,
        DATABASE_SEQUELIZE,
      ],
    },
    {
      provide: CONTENT_IMPORT_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresContentImportRepository(
              new RlsDatabaseContext(sequelize),
            )
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: ContentImportService,
      useFactory: (
        repository: ContentImportRepository | null,
        learning: StudentLearningService,
        rag: ApexRagClient | null,
        agentDocuments: AgentDocumentService,
        provider: AiProvider,
        usage: AiUsageService,
      ) => {
        const service = new ContentImportService(
          repository,
          learning,
          rag,
          undefined,
          agentDocuments,
          new ImportSubjectReader(provider, usage),
        );
        agentDocuments.onRemove((account, documentId) =>
          service.eraseForAgentDocument(account, documentId),
        );
        return service;
      },
      inject: [
        CONTENT_IMPORT_REPOSITORY,
        StudentLearningService,
        APEX_RAG_CLIENT,
        AgentDocumentService,
        AI_PROVIDER,
        AiUsageService,
      ],
    },
    {
      provide: PERSONAL_TOPIC_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresPersonalTopicRepository(
              new RlsDatabaseContext(sequelize),
              // Sem a chave do Firecrawl não há pesquisa, logo não há teto a controlar.
              loadResearchConfig()?.monthlySearches ?? null,
            )
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: WEB_RESEARCHER,
      useFactory: (): WebResearcher | null => {
        const config = loadResearchConfig();
        if (!config) return null;
        return config.provider === 'ai'
          ? new AiWebResearcher(config)
          : new FirecrawlResearcher(config);
      },
    },
    {
      provide: PersonalTopicService,
      useFactory: (
        repository: PersonalTopicRepository | null,
        imports: ContentImportRepository | null,
        researcher: WebResearcher | null,
        provider: AiProvider,
        usage: AiUsageService,
      ) =>
        new PersonalTopicService(repository, imports, researcher, {
          provider,
          usage,
        }),
      inject: [
        PERSONAL_TOPIC_REPOSITORY,
        CONTENT_IMPORT_REPOSITORY,
        WEB_RESEARCHER,
        AI_PROVIDER,
        AiUsageService,
      ],
    },
  ],
  exports: [CONTENT_IMPORT_REPOSITORY],
})
export class LearningModule {}
