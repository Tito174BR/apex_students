import { Module } from '@nestjs/common';
import type { Sequelize } from 'sequelize';
import {
  SOCIAL_REPOSITORY,
  type SocialRepository,
} from '../../core/ports/social-repository.js';
import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
} from '../../core/ports/realtime-publisher.js';
import { PostgresSocialRepository } from '../../infrastructure/social/postgres-social.repository.js';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { AuthModule } from '../auth/auth.module.js';
import {
  AUTH_REPOSITORY,
  type AuthRepository,
} from '../../core/ports/auth-repository.js';
import {
  IMAGE_MODERATOR,
  type ImageModerator,
} from '../../core/ports/image-moderator.js';
import { LocalImageModerator } from '../../infrastructure/moderation/local-image-moderator.js';
import { loadModerationConfig } from '../../platform/config/moderation-config.js';
import {
  OBJECT_STORAGE,
  type ObjectStorage,
} from '../../core/ports/object-storage.js';
import {
  FEEDBACK_REPOSITORY,
  type FeedbackRepository,
} from '../../core/ports/feedback-repository.js';
import { PostgresFeedbackRepository } from '../../infrastructure/feedback/postgres-feedback.repository.js';
import { SocialNetworkController } from './social-network.controller.js';
import { SocialController } from './social.controller.js';
import { SocialService, type ImageModeration } from './social.service.js';
import { SocialMediaController } from './social-media.controller.js';

@Module({
  imports: [AuthModule],
  controllers: [
    SocialController,
    SocialNetworkController,
    SocialMediaController,
  ],
  providers: [
    {
      provide: SOCIAL_REPOSITORY,
      useFactory: (sequelize: Sequelize | null) =>
        sequelize
          ? new PostgresSocialRepository(new RlsDatabaseContext(sequelize))
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      // Filtro de imagens (BR-SOCIAL-011); `null` com IMAGE_MODERATION desligado (dev).
      provide: IMAGE_MODERATOR,
      useFactory: (): ImageModerator | null => {
        const config = loadModerationConfig();
        if (config.mode !== 'local') return null;
        const moderator = new LocalImageModerator(config.cacheDir);
        moderator.warmUp();
        return moderator;
      },
    },
    {
      provide: FEEDBACK_REPOSITORY,
      useFactory: (sequelize: Sequelize | null): FeedbackRepository | null =>
        sequelize
          ? new PostgresFeedbackRepository(new RlsDatabaseContext(sequelize))
          : null,
      inject: [DATABASE_SEQUELIZE],
    },
    {
      provide: SocialService,
      useFactory: (
        repository: SocialRepository | null,
        realtime: RealtimePublisher | null,
        moderator: ImageModerator | null,
        auth: AuthRepository | null,
        storage: ObjectStorage | null,
        feedback: FeedbackRepository | null,
      ) => {
        const moderation: ImageModeration | null =
          moderator && auth
            ? {
                moderator,
                thresholds: loadModerationConfig().thresholds,
                suspendAccount: (userId, reason) =>
                  auth.suspendAccount(userId, reason),
              }
            : null;
        if (!repository) {
          // Sem banco (ex.: testes de rota stateless): as rotas sociais
          // persistidas respondem erro ao serem usadas.
          return new SocialService(
            {
              run: () => Promise.reject(new Error('DATABASE_URL is required')),
            },
            realtime,
          );
        }
        return new SocialService(
          repository,
          realtime,
          moderation,
          storage,
          process.env.APP_ENV !== 'production',
          feedback,
        );
      },
      inject: [
        SOCIAL_REPOSITORY,
        REALTIME_PUBLISHER,
        IMAGE_MODERATOR,
        AUTH_REPOSITORY,
        OBJECT_STORAGE,
        FEEDBACK_REPOSITORY,
      ],
    },
  ],
})
export class SocialModule {}
