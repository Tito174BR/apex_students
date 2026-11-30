import { OneAiCallAtATimeInterceptor } from '../../platform/http/one-ai-call-at-a-time.interceptor.js';
import { Throttle } from '@nestjs/throttler';
import { ROUTE_LIMITS } from '../../platform/http/throttling.js';
import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { EmailVerifiedGuard } from '../auth/email-verified.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { PLAN_CATALOG } from '../../core/subscription/plan-catalog.js';
import { AiUsageService } from './ai-usage.service.js';
import { AiModelService, optionalModel } from './ai-model.service.js';
import { AI_PROVIDER, type AiProvider } from '../../core/ports/ai-provider.js';
import type { ConversationTurn } from '../../core/tutor/conversation-window.js';
import {
  TutorService,
  type TutorContext,
  type TutorRequest,
} from './tutor.service.js';

import { guardTutorMessage } from './tutor-input.js';
import { TutorContextService } from './tutor-context.service.js';

const MAX_HISTORY_ITEMS = 50;

interface TutorChatBody {
  message?: unknown;
  history?: unknown;
  context?: unknown;
  temperature?: unknown;
  maxOutputTokens?: unknown;
  model?: unknown;
}

@Controller()
export class AiController {
  constructor(
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
    private readonly tutorService: TutorService,
    private readonly aiUsage: AiUsageService,
    private readonly aiModels: AiModelService,
    private readonly tutorContext: TutorContextService,
  ) {}

  @Get('ai/health')
  async health() {
    return { available: await this.aiProvider.health() };
  }

  /** Modelos que o plano da conta pode escolher e que o provedor tem no ar. */
  @Get('ai/models')
  @UseGuards(AuthGuard)
  models(@CurrentAccount() account: AuthAccount) {
    return this.aiModels.catalog(account.plan);
  }

  @Post('tutor/chat')
  @UseInterceptors(OneAiCallAtATimeInterceptor)
  @Throttle(ROUTE_LIMITS.tutorMessage)
  @HttpCode(200)
  @UseGuards(AuthGuard, EmailVerifiedGuard)
  async chat(
    @CurrentAccount() account: AuthAccount,
    @Body() body: TutorChatBody,
  ) {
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

    if (body.history !== undefined && !isHistory(body.history)) {
      throw new BadRequestException(
        `history must be a list of up to ${MAX_HISTORY_ITEMS} user/assistant messages`,
      );
    }
    if (body.context !== undefined && !isContext(body.context)) {
      throw new BadRequestException('context must have topic and discipline');
    }

    const message = guardTutorMessage(body.message, 12_000);
    const models = await this.aiModels.candidates(
      account.plan,
      optionalModel(body.model),
      message,
    );
    const request: TutorRequest = {
      message,
      models,
      contextBlocks: await this.tutorContext.blocks(account),
      maxResponseChars: PLAN_CATALOG[account.plan].limits.aiResponseMaxChars,
      ...(body.history !== undefined ? { history: body.history } : {}),
      ...(body.context !== undefined ? { context: body.context } : {}),
      ...(body.temperature !== undefined
        ? { temperature: body.temperature }
        : {}),
      ...(body.maxOutputTokens !== undefined
        ? { maxOutputTokens: body.maxOutputTokens }
        : {}),
    };

    const reservation = await this.aiUsage.reserve(account);
    const startedAt = Date.now();
    try {
      const response = await this.tutorService.reply(request);
      const quota = await this.aiUsage.record(account, reservation, {
        model: response.model,
        operation: 'tutor.chat',
        promptTokens: response.usage.promptTokens,
        completionTokens: response.usage.completionTokens,
        latencyMs: Date.now() - startedAt,
      });
      return { ...response, quota };
    } catch (error) {
      await this.aiUsage.release(account, reservation);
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

function isHistory(value: unknown): value is ConversationTurn[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_HISTORY_ITEMS &&
    value.every((item: unknown) => {
      if (typeof item !== 'object' || item === null) return false;
      const turn = item as Record<string, unknown>;
      return (
        (turn.role === 'user' || turn.role === 'assistant') &&
        typeof turn.content === 'string' &&
        turn.content.length <= 12_000
      );
    })
  );
}

function isContext(value: unknown): value is TutorContext {
  if (typeof value !== 'object' || value === null) return false;
  const context = value as Record<string, unknown>;
  return (
    typeof context.topic === 'string' &&
    context.topic.trim().length > 0 &&
    context.topic.length <= 200 &&
    typeof context.discipline === 'string' &&
    context.discipline.trim().length > 0 &&
    context.discipline.length <= 200
  );
}
