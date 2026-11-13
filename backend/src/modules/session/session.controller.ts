import {
  BadRequestException,
  Body,
  Controller,
  ConflictException,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request } from 'express';
import { JOB_QUEUE, type JobQueue } from '../../core/ports/job-queue.js';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import {
  isSessionStatus,
  validateSessionTransition,
  type SessionStatus,
} from '../../core/session/session-state.js';
import { SessionRepository } from './session.repository.js';
import type { ActivityInput } from './session.repository.js';
import type { StudySignals } from '../../core/study/study-decision.js';
import type { AttemptInput } from './session.repository.js';

interface TransitionRequest {
  from?: SessionStatus;
  to?: SessionStatus;
}

interface StartRequest {
  objectiveId?: unknown;
}

interface CheckpointRequest {
  state?: unknown;
}

interface AttemptRequest {
  answer?: unknown;
  correct?: unknown;
  score?: unknown;
  latencyMs?: unknown;
  hintCount?: unknown;
}

interface ActivityRequest {
  conceptId?: unknown;
  type?: unknown;
  policy?: unknown;
  reason?: unknown;
  confidence?: unknown;
  payload?: unknown;
}

interface NextActivityRequest extends Partial<StudySignals> {
  conceptId?: unknown;
}

@Controller('sessions')
export class SessionController {
  constructor(
    @Inject(SessionRepository)
    private readonly sessions: SessionRepository,
    @Inject(AuthContextRepository)
    private readonly auth: AuthContextRepository,
    @Inject(JOB_QUEUE) private readonly jobs: JobQueue,
  ) {}

  @Post()
  @HttpCode(201)
  async start(@Body() body: StartRequest, @Req() request: Request) {
    const objectiveId = this.requireId(body.objectiveId, 'objectiveId');
    const studentId = await this.studentId(request);
    try {
      return await this.sessions.start(studentId, objectiveId);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('student already has an active session');
      }
      throw error;
    }
  }

  @Get('current')
  async current(@Req() request: Request) {
    return this.sessions.findActive(await this.studentId(request));
  }

  @Get('objectives')
  async objectives(@Req() request: Request) {
    return this.sessions.listObjectives(await this.studentId(request));
  }

  @Get('progress')
  async progress(@Req() request: Request) {
    return this.sessions.listProgress(await this.studentId(request));
  }

  @Post(':id/checkpoint')
  @HttpCode(201)
  async checkpoint(
    @Param('id') sessionId: string,
    @Body() body: CheckpointRequest,
    @Req() request: Request,
  ) {
    if (!isRecord(body.state))
      throw new BadRequestException('state must be an object');
    return this.sessions.checkpoint(
      await this.studentId(request),
      this.requireId(sessionId, 'id'),
      body.state,
    );
  }

  @Get(':id/activities')
  async activities(@Param('id') sessionId: string, @Req() request: Request) {
    return this.sessions.listActivities(
      await this.studentId(request),
      this.requireId(sessionId, 'id'),
    );
  }

  @Post(':id/activities')
  @HttpCode(201)
  async createActivity(
    @Param('id') sessionId: string,
    @Body() body: ActivityRequest,
    @Req() request: Request,
  ) {
    const input = parseActivity(body);
    return this.sessions.createActivity(
      await this.studentId(request),
      this.requireId(sessionId, 'id'),
      input,
    );
  }

  @Post(':id/next-activity')
  @HttpCode(201)
  async nextActivity(
    @Param('id') sessionId: string,
    @Body() body: NextActivityRequest,
    @Req() request: Request,
  ) {
    if (body && Object.keys(body).length > 0 && !hasStudySignals(body)) {
      throw new BadRequestException('invalid study signals');
    }
    const studentId = await this.studentId(request);
    if (!body || Object.keys(body).length === 0) {
      return this.sessions.generateNextActivityFromState(
        studentId,
        this.requireId(sessionId, 'id'),
      );
    }
    if (!hasStudySignals(body))
      throw new BadRequestException('invalid study signals');
    const conceptId = (body as NextActivityRequest).conceptId;
    const signals: StudySignals = {
      mastery: body.mastery,
      retention: body.retention,
      prerequisiteMastery: body.prerequisiteMastery,
      misconceptionCount: body.misconceptionCount,
      reviewDue: body.reviewDue,
    };
    return this.sessions.generateNextActivity(
      studentId,
      this.requireId(sessionId, 'id'),
      signals,
      typeof conceptId === 'string' ? conceptId : null,
    );
  }

  @Post(':id/next-activity/async')
  @HttpCode(202)
  async queueNextActivity(
    @Param('id') sessionId: string,
    @Req() request: Request,
  ) {
    const studentId = await this.studentId(request);
    const id = this.requireId(sessionId, 'id');
    const job = await this.jobs.enqueue(
      'STUDY_ACTIVITY_GENERATE',
      { studentId, sessionId: id },
      { idempotencyKey: `study-next:${id}` },
    );
    return { ...job, sessionId: id };
  }

  @Post(':id/attempts/:activityId')
  @HttpCode(201)
  async attempt(
    @Param('id') sessionId: string,
    @Param('activityId') activityId: string,
    @Body() body: AttemptRequest,
    @Req() request: Request,
  ) {
    const input = parseAttempt(body);
    return this.sessions.recordAttempt(
      await this.studentId(request),
      this.requireId(sessionId, 'id'),
      this.requireId(activityId, 'activityId'),
      input,
    );
  }

  @Post(':id/transition')
  async persistTransition(
    @Param('id') sessionId: string,
    @Body() body: TransitionRequest,
    @Req() request: Request,
  ) {
    if (!isSessionStatus(body.to)) {
      throw new BadRequestException('to must be a valid session status');
    }
    const result = await this.sessions.transition(
      await this.studentId(request),
      this.requireId(sessionId, 'id'),
      body.to,
    );
    if (!result) throw new BadRequestException('session not found');
    return result;
  }

  @Post('transition')
  @HttpCode(200)
  transition(@Body() body: TransitionRequest) {
    if (!isSessionStatus(body.from) || !isSessionStatus(body.to)) {
      throw new BadRequestException(
        'from and to must be valid session statuses',
      );
    }

    return validateSessionTransition(body.from, body.to);
  }

  private async studentId(request: Request): Promise<string> {
    if (!this.sessions.available || !this.auth.available) {
      throw new ServiceUnavailableException('database is not configured');
    }
    const token =
      request.headers.cookie
        ?.split(';')
        .find((item) => item.trim().startsWith('apex_session='))
        ?.trim()
        .slice('apex_session='.length) || '';
    const context = await this.auth.findByToken(token);
    if (!context) throw new BadRequestException('no active session');
    return context.user.id;
  }

  private requireId(value: unknown, field: string): string {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException(`${field} is required`);
    }
    return value.trim();
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}

function parseAttempt(body: AttemptRequest): AttemptInput {
  if (!isRecord(body.answer))
    throw new BadRequestException('answer must be an object');
  if (typeof body.score !== 'number' || body.score < 0 || body.score > 1) {
    throw new BadRequestException('score must be between 0 and 1');
  }
  if (body.correct !== undefined && typeof body.correct !== 'boolean') {
    throw new BadRequestException('correct must be a boolean');
  }
  if (
    body.latencyMs !== undefined &&
    (typeof body.latencyMs !== 'number' ||
      !Number.isInteger(body.latencyMs) ||
      body.latencyMs < 0)
  ) {
    throw new BadRequestException('latencyMs must be a non-negative integer');
  }
  if (
    body.hintCount !== undefined &&
    (typeof body.hintCount !== 'number' ||
      !Number.isInteger(body.hintCount) ||
      body.hintCount < 0)
  ) {
    throw new BadRequestException('hintCount must be a non-negative integer');
  }
  return {
    answer: body.answer,
    correct: body.correct as boolean | undefined,
    score: body.score,
    latencyMs: body.latencyMs as number | undefined,
    hintCount: body.hintCount as number | undefined,
  };
}

function parseActivity(body: ActivityRequest): ActivityInput {
  const types = [
    'LEARN',
    'PRACTICE',
    'REVIEW',
    'REMEDIATE',
    'PREREQUISITE_REVIEW',
    'ASSESS',
    'ADVANCE',
  ];
  if (typeof body.type !== 'string' || !types.includes(body.type)) {
    throw new BadRequestException('type must be a valid activity type');
  }
  if (typeof body.policy !== 'string' || !body.policy.trim()) {
    throw new BadRequestException('policy is required');
  }
  if (typeof body.reason !== 'string' || !body.reason.trim()) {
    throw new BadRequestException('reason is required');
  }
  if (
    body.confidence !== undefined &&
    (typeof body.confidence !== 'number' ||
      body.confidence < 0 ||
      body.confidence > 1)
  ) {
    throw new BadRequestException('confidence must be between 0 and 1');
  }
  if (body.payload !== undefined && !isRecord(body.payload)) {
    throw new BadRequestException('payload must be an object');
  }
  return {
    conceptId: typeof body.conceptId === 'string' ? body.conceptId : null,
    type: body.type,
    policy: body.policy.trim(),
    reason: body.reason.trim(),
    confidence: body.confidence as number | undefined,
    payload: body.payload as Record<string, unknown> | undefined,
  };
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
