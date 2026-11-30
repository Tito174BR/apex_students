import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import {
  COGNITION_REPOSITORY,
  type CognitionRepository,
} from '../../core/ports/cognition-repository.js';
import { isUuid } from '../../core/shared/uuid.js';
import {
  allowedMisconceptionSources,
  confirmedMisconception,
} from '../../core/study/misconception.js';
import {
  forecastRetention,
  type RetentionForecastInput,
} from '../../core/study/retention-forecast.js';
import {
  decideNextActivity,
  type StudyDecision,
  type StudySignals,
} from '../../core/study/study-decision.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';

@Controller('study')
export class StudyController {
  constructor(
    @Inject(COGNITION_REPOSITORY)
    private readonly cognition: CognitionRepository | null = null,
  ) {}

  // Radar do Futuro: projeção pública, sem conta e sem gravar nada.
  @Post('retention-forecast')
  @HttpCode(200)
  retentionForecast(@Body() body: Partial<RetentionForecastInput>) {
    if (!hasRetentionForecastInput(body)) {
      throw new BadRequestException('invalid retention forecast input');
    }
    try {
      return forecastRetention(body);
    } catch (error) {
      throw new BadRequestException(
        messageOf(error, 'invalid retention forecast input'),
      );
    }
  }

  @Post('next-activity')
  @HttpCode(200)
  nextActivity(@Body() body: Partial<StudySignals>) {
    return decide(body);
  }

  @Post('decisions')
  @HttpCode(201)
  @UseGuards(AuthGuard)
  async recordDecision(
    @CurrentAccount() account: AuthAccount,
    @Body() body: Partial<StudySignals> & { sessionId?: unknown },
  ) {
    const { sessionId, ...signals } = body;
    if (!isUuid(sessionId) || !hasStudySignals(signals)) {
      throw new BadRequestException('invalid study decision input');
    }
    const recorded = await this.repository().recordDecision(
      account,
      sessionId,
      signals,
      decide(signals),
    );
    if (!recorded) throw new NotFoundException('session not found');
    return recorded;
  }

  @Post('misconceptions')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  async confirmMisconception(
    @CurrentAccount() account: AuthAccount,
    @Body()
    body: { conceptId?: unknown; description?: unknown; confidence?: unknown },
  ) {
    if (
      !isUuid(body.conceptId) ||
      typeof body.description !== 'string' ||
      typeof body.confidence !== 'number'
    ) {
      throw new BadRequestException('invalid misconception');
    }
    let input: ReturnType<typeof confirmedMisconception>;
    try {
      input = confirmedMisconception({
        conceptId: body.conceptId,
        description: body.description,
        confidence: body.confidence,
      });
    } catch (error) {
      throw new BadRequestException(messageOf(error, 'invalid misconception'));
    }
    const stored = await this.repository().confirmMisconception(account, input);
    if (!stored) throw new NotFoundException('concept not found');
    return stored;
  }

  @Patch('misconceptions/:id')
  @UseGuards(AuthGuard)
  async updateMisconception(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: { status?: unknown },
  ) {
    if (!isUuid(id)) throw new BadRequestException('invalid id');
    if (body.status !== 'WEAKENING' && body.status !== 'RESOLVED') {
      throw new BadRequestException('invalid misconception status');
    }
    const updated = await this.repository().updateMisconceptionStatus(
      account,
      id,
      body.status,
      allowedMisconceptionSources(body.status),
    );
    if (!updated) throw new NotFoundException('misconception not found');
    return updated;
  }

  private repository(): CognitionRepository {
    if (!this.cognition) {
      throw new ServiceUnavailableException('database is not configured');
    }
    return this.cognition;
  }
}

function decide(body: Partial<StudySignals>): StudyDecision {
  if (!hasStudySignals(body)) {
    throw new BadRequestException('invalid study signals');
  }
  try {
    return decideNextActivity(body);
  } catch (error) {
    throw new BadRequestException(messageOf(error, 'invalid study signals'));
  }
}

function hasRetentionForecastInput(
  value: Partial<RetentionForecastInput>,
): value is RetentionForecastInput {
  return (
    typeof value.mastery === 'number' &&
    typeof value.retention === 'number' &&
    typeof value.daysUntilGoal === 'number'
  );
}

function hasStudySignals(value: Partial<StudySignals>): value is StudySignals {
  return (
    typeof value.mastery === 'number' &&
    typeof value.retention === 'number' &&
    typeof value.prerequisiteMastery === 'number' &&
    typeof value.misconceptionCount === 'number' &&
    Number.isInteger(value.misconceptionCount) &&
    value.misconceptionCount >= 0 &&
    typeof value.reviewDue === 'boolean'
  );
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
