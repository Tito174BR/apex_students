import {
  BadRequestException,
  Body,
  Controller,
  Inject,
  HttpCode,
  Post,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import {
  decideNextActivity,
  type StudySignals,
  type StudyDecision,
} from '../../core/study/study-decision.js';
import {
  forecastRetention,
  type RetentionForecastInput,
} from '../../core/study/retention-forecast.js';
import { StudyDecisionRepository } from './study-decision.repository.js';

@Controller('study')
export class StudyController {
  constructor(
    @Inject(StudyDecisionRepository)
    private readonly decisions: StudyDecisionRepository | null = null,
    @Inject(AuthContextRepository)
    private readonly auth: AuthContextRepository | null = null,
  ) {}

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
        error instanceof Error
          ? error.message
          : 'invalid retention forecast input',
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
  async recordDecision(
    @Body() body: PersistDecisionRequest,
    @Req() request: Request,
  ) {
    const sessionId = body.sessionId;
    const signals = body as Partial<StudySignals>;
    if (typeof sessionId !== 'string' || !hasStudySignals(signals)) {
      throw new BadRequestException('invalid study decision input');
    }
    if (!this.decisions?.available || !this.auth?.available) {
      throw new ServiceUnavailableException('database is not configured');
    }
    const context = await this.auth.findByToken(readSessionToken(request));
    if (!context) throw new BadRequestException('no active session');
    const decision = decide(signals);
    return this.decisions.record(context.user.id, sessionId, signals, decision);
  }
}

interface PersistDecisionRequest extends Partial<StudySignals> {
  sessionId?: unknown;
}

function decide(body: Partial<StudySignals>): StudyDecision {
  if (!hasStudySignals(body)) {
    throw new BadRequestException('invalid study signals');
  }
  try {
    return decideNextActivity(body);
  } catch (error) {
    throw new BadRequestException(
      error instanceof Error ? error.message : 'invalid study signals',
    );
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

function readSessionToken(request: Request): string {
  const cookie = request.headers.cookie
    ?.split(';')
    .find((item) => item.trim().startsWith('apex_session='));
  return cookie?.trim().slice('apex_session='.length) || '';
}
