import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Put,
  Query,
  ServiceUnavailableException,
  ConflictException,
  UseGuards,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { CompleteSessionInput } from '../../core/ports/student-learning-repository.js';
import { isConfidence } from '../../core/study/topic-progress.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import {
  StudentLearningError,
  StudentLearningService,
} from './student-learning.service.js';

@Controller('users/me')
@UseGuards(AuthGuard)
export class StudentLearningController {
  constructor(private readonly service: StudentLearningService) {}

  @Get('study-plan')
  studyPlan(
    @CurrentAccount() account: AuthAccount,
    @Query('objectiveId') objectiveId?: string,
  ) {
    return this.handle(() =>
      this.service.studyPlan(account, optionalUuid(objectiveId, 'objectiveId')),
    );
  }

  @Get('study-plan/topics')
  topicChoices(
    @CurrentAccount() account: AuthAccount,
    @Query('objectiveId') objectiveId?: string,
  ) {
    return this.handle(() =>
      this.service.topicChoices(
        account,
        optionalUuid(objectiveId, 'objectiveId'),
      ),
    );
  }

  @Put('study-plan/topics')
  chooseTopics(
    @CurrentAccount() account: AuthAccount,
    @Body() body: { selectedTopicIds?: unknown },
    @Query('objectiveId') objectiveId?: string,
  ) {
    return this.handle(() =>
      this.service.chooseTopics(
        account,
        body?.selectedTopicIds,
        optionalUuid(objectiveId, 'objectiveId'),
      ),
    );
  }

  @Get('progress')
  progress(
    @CurrentAccount() account: AuthAccount,
    @Query('objectiveId') objectiveId?: string,
  ) {
    return this.handle(() =>
      this.service.progress(account, optionalUuid(objectiveId, 'objectiveId')),
    );
  }

  @Get('learning-path')
  learningPath(
    @CurrentAccount() account: AuthAccount,
    @Query('now') now?: string,
    @Query('objectiveId') objectiveId?: string,
  ) {
    if (!now || Number.isNaN(Date.parse(now))) {
      throw new BadRequestException('now must be an ISO date');
    }
    return this.handle(() =>
      this.service.path(account, now, optionalUuid(objectiveId, 'objectiveId')),
    );
  }

  @Get('progress/summary')
  progressSummary(
    @CurrentAccount() account: AuthAccount,
    @Query('now') now?: string,
    @Query('timezoneOffsetMinutes') offset?: string,
    @Query('days') days?: string,
    @Query('objectiveId') objectiveId?: string,
  ) {
    const timezoneOffsetMinutes = Number(offset);
    const parsedDays = days === undefined ? undefined : Number(days);
    if (!now || Number.isNaN(Date.parse(now))) {
      throw new BadRequestException('now must be an ISO date');
    }
    if (!Number.isInteger(timezoneOffsetMinutes)) {
      throw new BadRequestException('timezoneOffsetMinutes must be an integer');
    }
    if (parsedDays !== undefined && !Number.isInteger(parsedDays)) {
      throw new BadRequestException('days must be an integer');
    }
    return this.handle(() =>
      this.service.summary(account, {
        now,
        timezoneOffsetMinutes,
        ...(parsedDays !== undefined ? { days: parsedDays } : {}),
        ...(optionalUuid(objectiveId, 'objectiveId')
          ? { studentObjectiveId: objectiveId }
          : {}),
      }),
    );
  }

  @Get('next-activity')
  nextActivity(
    @CurrentAccount() account: AuthAccount,
    @Query('now') now?: string,
    @Query('objectiveId') objectiveId?: string,
  ) {
    if (!now || Number.isNaN(Date.parse(now))) {
      throw new BadRequestException('now must be an ISO date');
    }
    return this.handle(() =>
      this.service.nextActivity(
        account,
        now,
        optionalUuid(objectiveId, 'objectiveId'),
      ),
    );
  }

  @Post('learning/session-outcomes')
  @HttpCode(200)
  completeSession(
    @CurrentAccount() account: AuthAccount,
    @Body() body: Record<string, unknown>,
  ) {
    const input = sessionInput(body);
    return this.handle(() => this.service.completeSession(account, input));
  }

  private async handle<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof StudentLearningError) {
        if (error.code === 'UNAVAILABLE') {
          throw new ServiceUnavailableException(error.message);
        }
        if (error.code === 'CONFLICT') {
          throw new ConflictException(error.message);
        }
      }
      if (error instanceof Error) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}

function optionalUuid(value: string | undefined, field: string) {
  if (value === undefined) return undefined;
  if (!UUID_PATTERN.test(value))
    throw new BadRequestException(`${field} must be a UUID`);
  return value;
}

function sessionInput(body: Record<string, unknown>): CompleteSessionInput {
  const idempotencyKey = requiredUuid(body.idempotencyKey, 'idempotencyKey');
  const topicId = requiredUuid(body.topicId, 'topicId');
  const studentObjectiveId =
    body.studentObjectiveId === undefined
      ? undefined
      : requiredUuid(body.studentObjectiveId, 'studentObjectiveId');
  if (
    typeof body.completedAt !== 'string' ||
    Number.isNaN(Date.parse(body.completedAt)) ||
    typeof body.minutes !== 'number' ||
    !Number.isFinite(body.minutes) ||
    body.minutes < 0 ||
    body.minutes > 1440 ||
    typeof body.correct !== 'number' ||
    !Number.isInteger(body.correct) ||
    typeof body.total !== 'number' ||
    !Number.isInteger(body.total) ||
    typeof body.guessed !== 'number' ||
    !Number.isInteger(body.guessed) ||
    !isConfidence(body.confidence)
  ) {
    throw new BadRequestException('invalid session outcome');
  }
  return {
    idempotencyKey,
    topicId,
    ...(studentObjectiveId ? { studentObjectiveId } : {}),
    completedAt: body.completedAt,
    minutes: body.minutes,
    correct: body.correct,
    total: body.total,
    guessed: body.guessed,
    confidence: body.confidence,
  };
}

function requiredUuid(value: unknown, field: string): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new BadRequestException(`${field} must be a UUID`);
  }
  return value;
}
