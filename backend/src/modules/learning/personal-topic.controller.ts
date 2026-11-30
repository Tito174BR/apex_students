import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { isConfidence } from '../../core/study/topic-progress.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';
import { ROUTE_LIMITS } from '../../platform/http/throttling.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { handle, uuid } from './content-import.controller.js';
import { PersonalTopicService } from './personal-topic.service.js';

@Controller('users/me')
@UseGuards(AuthGuard)
export class PersonalTopicController {
  constructor(private readonly service: PersonalTopicService) {}

  @Get('personal-topics')
  list(@CurrentAccount() account: AuthAccount) {
    return handle(() => this.service.list(account));
  }

  @Get('personal-topics/:id')
  get(@CurrentAccount() account: AuthAccount, @Param('id') id: string) {
    return handle(() => this.service.get(account, uuid(id)));
  }

  /**
   * BR-PERSONAL-006: sessão com a autoavaliação (1 a 4) e, opcionalmente, o placar das
   * questões (`correct`, `total`, `guessed`) e `idempotencyKey` (UUID) contra envio repetido.
   */
  @Post('personal-topics/:id/sessions')
  @HttpCode(200)
  study(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: Record<string, unknown> | undefined,
  ) {
    const confidence = body?.confidence;
    if (!isConfidence(confidence)) {
      throw new BadRequestException('confidence must be 1, 2, 3 or 4');
    }
    const count = (value: unknown, field: string) => {
      if (value === undefined) return undefined;
      if (
        typeof value !== 'number' ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > 200
      )
        throw new BadRequestException(
          `${field} must be an integer from 0 to 200`,
        );
      return value;
    };
    const key = body?.idempotencyKey;
    if (
      key !== undefined &&
      (typeof key !== 'string' || !UUID_PATTERN.test(key))
    )
      throw new BadRequestException('idempotencyKey must be a UUID');
    const session = {
      confidence,
      correct: count(body?.correct, 'correct'),
      total: count(body?.total, 'total'),
      guessed: count(body?.guessed, 'guessed'),
      sessionKey: key,
    };
    // A regra pura recusa placar impossível; aqui vira 400 em vez de erro interno.
    if (
      (session.correct ?? 0) > (session.total ?? 0) ||
      (session.guessed ?? 0) > (session.correct ?? 0)
    )
      throw new BadRequestException('invalid session score');
    return handle(() => this.service.study(account, uuid(id), session));
  }

  @Patch('personal-contents/:id')
  @HttpCode(200)
  renameContent(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: { name?: unknown },
  ) {
    return handle(() =>
      this.service.renameContent(account, uuid(id), body?.name),
    );
  }

  @Post('personal-topics/:id/research/retry')
  @HttpCode(202)
  @Throttle(ROUTE_LIMITS.contentImport)
  retryResearch(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
  ) {
    return handle(() => this.service.retryResearch(account, uuid(id)));
  }

  @Delete('personal-topics/:id')
  @HttpCode(204)
  async remove(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
  ) {
    await handle(() => this.service.remove(account, uuid(id)));
  }

  /** Títulos sem correspondência de uma importação viram assuntos pessoais, com ou sem pesquisa. */
  @Post('content-imports/:id/personalize')
  @HttpCode(202)
  @Throttle(ROUTE_LIMITS.contentImport)
  personalize(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: { research?: unknown },
  ) {
    if (typeof body?.research !== 'boolean') {
      throw new BadRequestException('research must be true or false');
    }
    const research = body.research;
    return handle(() => this.service.personalize(account, uuid(id), research));
  }
}
