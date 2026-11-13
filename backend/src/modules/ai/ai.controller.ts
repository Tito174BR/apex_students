import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Post,
  Req,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { JOB_QUEUE, type JobQueue } from '../../core/ports/job-queue.js';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import {
  PlanQuotaExceededError,
  PlanUsageRepository,
} from '../plans/plan-usage.repository.js';
import { AI_PROVIDER, type AiProvider } from '../../core/ports/ai-provider.js';
import { TutorService, type TutorRequest } from './tutor.service.js';

interface TutorChatBody {
  message?: unknown;
  temperature?: unknown;
  maxOutputTokens?: unknown;
}

@Controller()
export class AiController {
  constructor(
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
    private readonly tutorService: TutorService,
    @Inject(AuthContextRepository) private readonly auth: AuthContextRepository,
    @Inject(PlanUsageRepository) private readonly usage: PlanUsageRepository,
    @Inject(JOB_QUEUE) private readonly jobs: JobQueue,
  ) {}

  @Get('ai/health')
  async health() {
    return { available: await this.aiProvider.health() };
  }

  @Get('ai/models')
  async models() {
    try {
      return { data: await this.aiProvider.listModels() };
    } catch {
      throw new BadGatewayException('AI provider is unavailable');
    }
  }

  @Post('tutor/chat')
  @HttpCode(200)
  async chat(@Body() body: TutorChatBody, @Req() httpRequest: Request) {
    if (
      typeof body.message !== 'string' ||
      !body.message.trim() ||
      body.message.length > 12_000
    ) {
      throw new BadRequestException(
        'message must contain between 1 and 12000 characters',
      );
    }
    if (
      body.temperature !== undefined &&
      typeof body.temperature !== 'number'
    ) {
      throw new BadRequestException('temperature must be a number');
    }
    if (
      body.maxOutputTokens !== undefined &&
      typeof body.maxOutputTokens !== 'number'
    ) {
      throw new BadRequestException('maxOutputTokens must be a number');
    }

    const tutorRequest: TutorRequest = {
      message: body.message.trim(),
      ...(body.temperature !== undefined
        ? { temperature: body.temperature }
        : {}),
      ...(body.maxOutputTokens !== undefined
        ? { maxOutputTokens: body.maxOutputTokens }
        : {}),
    };

    let reservationId: string | undefined;
    let userId: string | undefined;
    let providerSucceeded = false;
    try {
      if (!this.auth.available || !this.usage.available)
        throw new Error('database is not configured');
      const context = await this.auth.findByToken(
        readSessionToken(httpRequest),
      );
      if (!context) throw new BadRequestException('no active session');
      userId = context.user.id;
      reservationId = await this.usage.reserveTutorQuota(
        userId,
        randomUUID(),
        estimateTokens(
          tutorRequest.message,
          tutorRequest.maxOutputTokens ?? 500,
        ),
      );
      const startedAt = Date.now();
      const response = await this.tutorService.reply(tutorRequest);
      providerSucceeded = true;
      const usage = {
        provider: 'configured',
        model: response.model,
        promptTokens: response.usage.promptTokens,
        completionTokens: response.usage.completionTokens,
        latencyMs: Date.now() - startedAt,
        success: true,
      };
      try {
        await this.jobs.enqueue(
          'AI_USAGE_SETTLE',
          { reservationId, userId, usage },
          { idempotencyKey: `ai-usage:${reservationId}` },
        );
      } catch {
        await this.usage.settleTutorUsage(reservationId, userId, usage);
      }
      return response;
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      if (reservationId && userId && !providerSucceeded) {
        await this.usage
          .releaseTutorReservation(reservationId, userId)
          .catch(() => undefined);
      }
      if (error instanceof PlanQuotaExceededError)
        throw new HttpException(error.message, HttpStatus.TOO_MANY_REQUESTS);
      if (
        error instanceof Error &&
        /temperature|maxOutputTokens/.test(error.message)
      ) {
        throw new BadRequestException(error.message);
      }
      throw new BadGatewayException('AI provider is unavailable');
    }
  }
}

function estimateTokens(message: string, maxOutputTokens: number): number {
  return Math.max(1, Math.ceil(message.length / 4) + maxOutputTokens);
}

function readSessionToken(request: Request): string {
  const cookie = request.headers.cookie
    ?.split(';')
    .find((item) => item.trim().startsWith('apex_session='));
  return cookie?.trim().slice('apex_session='.length) || '';
}
