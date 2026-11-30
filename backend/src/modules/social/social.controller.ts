import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
} from '@nestjs/common';
import {
  computeAchievements,
  type AchievementStats,
} from '../../core/social/achievements.js';
import { validateProfile } from '../../core/social/public-profile.js';
import { computeRank, rankLadder } from '../../core/social/rank.js';

const STAT_KEYS: readonly (keyof AchievementStats)[] = [
  'sessions',
  'totalMinutes',
  'bestStreak',
  'masteredTopics',
  'questions',
  'errorsLogged',
];

// Sem persistência ainda: o perfil fica no navegador (ver
// docs/BACKEND_PENDENCIAS.md, seção 5); aqui só valem as regras.
@Controller('social')
export class SocialController {
  @Post('profile/validate')
  @HttpCode(200)
  validate(@Body() body: Record<string, unknown>) {
    if (typeof body !== 'object' || body === null) {
      throw new BadRequestException('profile body is required');
    }
    return validateProfile(body);
  }

  @Post('achievements')
  @HttpCode(200)
  achievements(@Body() body: Partial<Record<keyof AchievementStats, unknown>>) {
    if (!STAT_KEYS.every((key) => typeof body[key] === 'number')) {
      throw new BadRequestException(
        `stats must include numeric ${STAT_KEYS.join(', ')}`,
      );
    }
    try {
      return { items: computeAchievements(body as AchievementStats) };
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'invalid stats',
      );
    }
  }

  @Get('rank/ladder')
  ladder() {
    return rankLadder();
  }

  @Post('rank')
  @HttpCode(200)
  rank(@Body() body: { masterySum?: unknown; overdueReviews?: unknown }) {
    if (
      typeof body.masterySum !== 'number' ||
      typeof body.overdueReviews !== 'number'
    ) {
      throw new BadRequestException(
        'masterySum and overdueReviews must be numbers',
      );
    }
    try {
      return computeRank({
        masterySum: body.masterySum,
        overdueReviews: body.overdueReviews,
      });
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'invalid rank input',
      );
    }
  }
}
