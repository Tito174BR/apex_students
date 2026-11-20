import {
  BadRequestException,
  Body,
  Controller,
  Inject,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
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
import {
  allowedMisconceptionSources,
  confirmedMisconception,
} from '../../core/study/misconception.js';
import { MisconceptionRepository } from './misconception.repository.js';

@Controller('study')
export class StudyController {
  constructor(
    @Inject(StudyDecisionRepository)
    private readonly decisions: StudyDecisionRepository | null = null,
    @Inject(AuthContextRepository)
    private readonly auth: AuthContextRepository | null = null,
    @Inject(MisconceptionRepository)
    private readonly misconceptions: MisconceptionRepository | null = null,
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

  @Post('misconceptions')
  @HttpCode(200)
  async confirmMisconception(
    @Body() body: ConfirmMisconceptionRequest,
    @Req() request: Request,
  ) {
    const context = await this.authenticated(request);
    if (
      typeof body.conceptId !== 'string' ||
      !UUID_PATTERN.test(body.conceptId) ||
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
      throw new BadRequestException(messageOf(error));
    }
    try {
      return await this.misconceptions!.confirm(context.user.id, input);
    } catch (error) {
      // 23503: FK violation, the concept does not exist. Other database errors stay 500.
      if ((error as { code?: unknown }).code === '23503') {
        throw new NotFoundException('concept not found');
      }
      throw error;
    }
  }

  @Patch('misconceptions/:id')
  async updateMisconception(
    @Param('id') id: string,
    @Body() body: { status?: unknown },
    @Req() request: Request,
  ) {
    if (!UUID_PATTERN.test(id)) throw new BadRequestException('invalid id');
    if (body.status !== 'WEAKENING' && body.status !== 'RESOLVED') {
      throw new BadRequestException('invalid misconception status');
    }
    const context = await this.authenticated(request);
    const updated = await this.misconceptions!.updateStatus(
      context.user.id,
      id,
      body.status,
      allowedMisconceptionSources(body.status),
    );
    if (!updated) throw new NotFoundException('misconception not found');
    return updated;
  }

  private async authenticated(request: Request) {
    if (!this.misconceptions?.available || !this.auth?.available) {
      throw new ServiceUnavailableException('database is not configured');
    }
    const context = await this.auth.findByToken(readSessionToken(request));
    if (!context) throw new BadRequestException('no active session');
    return context;
  }
}

interface PersistDecisionRequest extends Partial<StudySignals> {
  sessionId?: unknown;
}

interface ConfirmMisconceptionRequest {
  conceptId?: unknown;
  description?: unknown;
  confidence?: unknown;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'invalid misconception';
}
