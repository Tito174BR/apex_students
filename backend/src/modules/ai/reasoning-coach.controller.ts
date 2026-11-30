import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { AiUsage } from '../../core/ports/ai-provider.js';
import { OneAiCallAtATimeInterceptor } from '../../platform/http/one-ai-call-at-a-time.interceptor.js';
import { ROUTE_LIMITS } from '../../platform/http/throttling.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { EmailVerifiedGuard } from '../auth/email-verified.guard.js';
import { AiUsageService } from './ai-usage.service.js';
import {
  ReasoningCoachService,
  type ReasoningContext,
} from './reasoning-coach.service.js';

type ReasoningBody = Partial<Record<keyof ReasoningContext, unknown>>;

/** Coach de raciocínio: hipótese do equívoco e escada socrática, na cota de apoio ao estudo. */
@Controller('learning/reasoning')
@UseGuards(AuthGuard, EmailVerifiedGuard)
@UseInterceptors(OneAiCallAtATimeInterceptor)
@Throttle(ROUTE_LIMITS.tutorMessage)
export class ReasoningCoachController {
  constructor(
    private readonly coach: ReasoningCoachService,
    private readonly aiUsage: AiUsageService,
  ) {}

  @Post('analyze')
  @HttpCode(200)
  analyze(@CurrentAccount() account: AuthAccount, @Body() body: ReasoningBody) {
    const context = reasoningContext(body);
    return this.run(account, () => this.coach.analyze(context));
  }

  @Post('socratic')
  @HttpCode(200)
  socratic(
    @CurrentAccount() account: AuthAccount,
    @Body() body: ReasoningBody,
  ) {
    const context = reasoningContext(body);
    return this.run(account, () => this.coach.socratic(context));
  }

  private async run<T extends { model: string; usage: AiUsage }>(
    account: AuthAccount,
    operation: () => Promise<T>,
  ) {
    const reservation = await this.aiUsage.reserve(account, 'learning.assist');
    const startedAt = Date.now();
    let response: T;
    try {
      response = await operation();
    } catch {
      await this.aiUsage.release(account, reservation);
      throw new BadGatewayException('reasoning coach is unavailable');
    }
    const quota = await this.aiUsage.record(account, reservation, {
      model: response.model,
      operation: 'learning.assist',
      promptTokens: response.usage.promptTokens,
      completionTokens: response.usage.completionTokens,
      latencyMs: Date.now() - startedAt,
    });
    return { ...response, quota };
  }
}

export function reasoningContext(body: ReasoningBody): ReasoningContext {
  for (const field of ['question', 'studentReasoning'] as const) {
    const value = body[field];
    if (typeof value !== 'string' || !value.trim() || value.length > 4_000) {
      throw new BadRequestException(`invalid ${field}`);
    }
  }
  for (const field of ['givenAnswer', 'correctAnswer'] as const) {
    const value = body[field];
    if (
      value !== undefined &&
      (typeof value !== 'string' || value.length > 2_000)
    ) {
      throw new BadRequestException(`invalid ${field}`);
    }
  }
  return {
    question: String(body.question).trim(),
    studentReasoning: String(body.studentReasoning).trim(),
    ...(typeof body.givenAnswer === 'string' && body.givenAnswer.trim()
      ? { givenAnswer: body.givenAnswer.trim() }
      : {}),
    ...(typeof body.correctAnswer === 'string' && body.correctAnswer.trim()
      ? { correctAnswer: body.correctAnswer.trim() }
      : {}),
  };
}
