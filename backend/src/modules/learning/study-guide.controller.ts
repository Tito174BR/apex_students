import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { SCREENSHOT_MAX_BYTES } from '../../core/feedback/screenshot.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';
import { WaitForAiCallInterceptor } from '../../platform/http/one-ai-call-at-a-time.interceptor.js';
import { ROUTE_LIMITS } from '../../platform/http/throttling.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { CurrentSessionId } from '../auth/current-session-id.decorator.js';
import { EmailVerifiedGuard } from '../auth/email-verified.guard.js';
import { PERSONAL_PREFIX } from './personal-study-material.service.js';
import { StudyGuideService } from './study-guide.service.js';

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= 200;

function uuid(value: string, field: string): string {
  if (!UUID_PATTERN.test(value))
    throw new BadRequestException(`invalid ${field}`);
  return value;
}

/** BR-STUDY-013: questionário, correção, aula e reporte da primeira etapa do estudo. */
@Controller('learning/study')
@UseGuards(AuthGuard, EmailVerifiedGuard)
export class StudyGuideController {
  constructor(private readonly service: StudyGuideService) {}

  @Post('quiz')
  @Throttle(ROUTE_LIMITS.studyQuiz)
  @UseInterceptors(WaitForAiCallInterceptor)
  @HttpCode(200)
  createQuiz(
    @CurrentAccount() account: AuthAccount,
    @CurrentSessionId() sessionId: string,
    @Body()
    body: {
      topic?: { id?: unknown; topic?: unknown; discipline?: unknown };
      practice?: unknown;
    },
  ) {
    const topic = body?.topic;
    if (
      !topic ||
      !isText(topic.id) ||
      !isText(topic.topic) ||
      !isText(topic.discipline)
    )
      throw new BadRequestException('topic must have id, topic and discipline');
    const personalId = topic.id.startsWith(PERSONAL_PREFIX)
      ? uuid(topic.id.slice(PERSONAL_PREFIX.length), 'topic id')
      : null;
    return this.service.createQuiz(account, sessionId, {
      topic: {
        id: topic.id,
        topic: topic.topic.trim(),
        discipline: topic.discipline.trim(),
      },
      personalId,
      practice: body?.practice === true,
    });
  }

  @Get('quiz/:id')
  getQuiz(@CurrentAccount() account: AuthAccount, @Param('id') id: string) {
    return this.service.getQuiz(account, uuid(id, 'quiz id'));
  }

  @Post('quiz/:id/answers')
  @HttpCode(200)
  answers(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: { answers?: unknown },
  ) {
    return this.service.submitAnswers(
      account,
      uuid(id, 'quiz id'),
      body?.answers,
    );
  }

  @Post('quiz/:id/checks')
  @HttpCode(200)
  checks(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: { answers?: unknown },
  ) {
    return this.service.submitChecks(
      account,
      uuid(id, 'quiz id'),
      body?.answers,
    );
  }

  @Post('quiz/:id/lesson')
  @UseInterceptors(WaitForAiCallInterceptor)
  @HttpCode(200)
  lesson(
    @CurrentAccount() account: AuthAccount,
    @CurrentSessionId() sessionId: string,
    @Param('id') id: string,
    @Query('review') review?: string,
  ) {
    return this.service.lesson(
      account,
      sessionId,
      uuid(id, 'quiz id'),
      review === '1',
    );
  }

  // Aceita JSON (sem imagem) ou multipart com o campo `screenshot`. O limite do upload é 1 byte
  // acima do teto para o serviço recusar com mensagem clara em vez de um 413 genérico.
  @Post('quiz/:id/questions/:questionId/report')
  @Throttle(ROUTE_LIMITS.feedback)
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('screenshot', {
      limits: { fileSize: SCREENSHOT_MAX_BYTES + 1, files: 1 },
    }),
  )
  report(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Param('questionId') questionId: string,
    @Body() body: { reason?: unknown; comment?: unknown; recall?: unknown },
    @Headers('user-agent') userAgent: string | undefined,
    @UploadedFile() screenshot?: { buffer: Buffer },
  ) {
    // `q<n>`: questão; `p<n>`: página da aula (o "pare e pense" e sua resposta esperada).
    if (!/^[qp]\d{1,2}$/.test(questionId))
      throw new BadRequestException('invalid question id');
    return this.service.report(
      account,
      uuid(id, 'quiz id'),
      questionId,
      body ?? {},
      userAgent?.slice(0, 300) ?? null,
      screenshot ?? null,
    );
  }
}
