import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { isSessionStatus } from '../../core/session/session-state.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import {
  StudySessionError,
  StudySessionService,
} from './study-session.service.js';

@Controller('users/me/study-sessions')
@UseGuards(AuthGuard)
export class StudySessionController {
  constructor(private readonly service: StudySessionService) {}

  @Get('active')
  active(@CurrentAccount() account: AuthAccount) {
    return this.handle(() => this.service.active(account));
  }

  @Post()
  @HttpCode(201)
  start(
    @CurrentAccount() account: AuthAccount,
    @Body() body: Record<string, unknown>,
  ) {
    return this.handle(() => this.startInput(account, body));
  }

  @Put(':id/checkpoint')
  @HttpCode(200)
  checkpoint(
    @CurrentAccount() account: AuthAccount,
    @Param('id') sessionId: string,
    @Body() body: Record<string, unknown>,
  ) {
    const correctAnswers = nonNegativeInt(
      body.correctAnswers,
      'correctAnswers',
    );
    const totalQuestions = nonNegativeInt(
      body.totalQuestions,
      'totalQuestions',
    );
    const guessedAnswers = nonNegativeInt(
      body.guessedAnswers,
      'guessedAnswers',
    );
    validScore(correctAnswers, totalQuestions, guessedAnswers);
    return this.handle(() =>
      this.service.checkpoint(account, {
        sessionId: requiredUuid(sessionId, 'id'),
        expectedVersion: positiveInt(body.expectedVersion, 'expectedVersion'),
        state: jsonObject(body.state, 'state'),
        elapsedSeconds: nonNegativeInt(body.elapsedSeconds, 'elapsedSeconds'),
        correctAnswers,
        totalQuestions,
        guessedAnswers,
      }),
    );
  }

  @Post(':id/transition')
  @HttpCode(200)
  transition(
    @CurrentAccount() account: AuthAccount,
    @Param('id') sessionId: string,
    @Body() body: Record<string, unknown>,
  ) {
    const from = body.from;
    const to = body.to;
    if (!isSessionStatus(from) || !isSessionStatus(to)) {
      throw new BadRequestException(
        'from and to must be valid session statuses',
      );
    }
    return this.handle(() =>
      this.service.transition(
        account,
        requiredUuid(sessionId, 'id'),
        from,
        to,
        positiveInt(body.expectedVersion, 'expectedVersion'),
      ),
    );
  }

  private async handle<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof StudySessionError) {
        if (error.code === 'UNAVAILABLE')
          throw new ServiceUnavailableException(error.message);
        if (error.code === 'CONFLICT')
          throw new ConflictException(error.message);
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  private startInput(account: AuthAccount, body: Record<string, unknown>) {
    const correctAnswers = nonNegativeInt(
      body.correctAnswers,
      'correctAnswers',
    );
    const totalQuestions = nonNegativeInt(
      body.totalQuestions,
      'totalQuestions',
    );
    const guessedAnswers = nonNegativeInt(
      body.guessedAnswers,
      'guessedAnswers',
    );
    validScore(correctAnswers, totalQuestions, guessedAnswers);
    return this.service.start(account, {
      topicId: requiredUuid(body.topicId, 'topicId'),
      ...(body.studentObjectiveId === undefined
        ? {}
        : {
            studentObjectiveId: requiredUuid(
              body.studentObjectiveId,
              'studentObjectiveId',
            ),
          }),
      planSnapshot: jsonObject(body.planSnapshot, 'planSnapshot'),
      state: jsonObject(body.state, 'state'),
      elapsedSeconds: nonNegativeInt(body.elapsedSeconds, 'elapsedSeconds'),
      correctAnswers,
      totalQuestions,
      guessedAnswers,
    });
  }
}

function requiredUuid(value: unknown, field: string): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new BadRequestException(`${field} must be a UUID`);
  }
  return value;
}

function jsonObject(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException(`${field} must be an object`);
  }
  return value as Record<string, unknown>;
}

function nonNegativeInt(value: unknown, field: string): number {
  if (!Number.isInteger(value) || (value as number) < 0) {
    throw new BadRequestException(`${field} must be a non-negative integer`);
  }
  return value as number;
}

function positiveInt(value: unknown, field: string): number {
  if (!Number.isInteger(value) || (value as number) < 1) {
    throw new BadRequestException(`${field} must be a positive integer`);
  }
  return value as number;
}

function validScore(correct: number, total: number, guessed: number): void {
  if (correct > total || guessed > correct) {
    throw new BadRequestException(
      'answers must satisfy guessed <= correct <= total',
    );
  }
}
