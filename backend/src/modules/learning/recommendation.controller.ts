import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { AdminGuard, PanelAreaOf } from '../admin/admin.guard.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { RecommendationService } from './recommendation.service.js';

/** Recomendações aprovadas de um assunto do catálogo (BR-RECO-001). */
@Controller('learning/recommendations')
@UseGuards(AuthGuard)
export class RecommendationController {
  constructor(private readonly service: RecommendationService) {}

  @Get()
  forTopic(
    @CurrentAccount() account: AuthAccount,
    @Query('topicId') topicId: string,
  ) {
    return this.service.forTopic(account, topicId);
  }
}

/** A equipe aprova ou recusa os links achados pela busca (auditado). */
@Controller('admin/recommendations')
@UseGuards(AuthGuard, AdminGuard)
@PanelAreaOf('recommendations')
export class RecommendationAdminController {
  constructor(private readonly service: RecommendationService) {}

  @Get()
  list(
    @CurrentAccount() account: AuthAccount,
    @Query('status') status: string,
  ) {
    return this.service.forReview(account, status);
  }

  @Patch(':id')
  review(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.service.review(account, id, body);
  }
}
