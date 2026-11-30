import { Throttle } from '@nestjs/throttler';
import { ROUTE_LIMITS } from '../../platform/http/throttling.js';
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
  Query,
  UseGuards,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { FlashcardsService } from './flashcards.service.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';

function uuid(value: string): string {
  if (!UUID_PATTERN.test(value))
    throw new BadRequestException('invalid flashcard id');
  return value;
}

@Controller('users/me/flashcards')
@UseGuards(AuthGuard)
export class FlashcardsController {
  constructor(private readonly flashcards: FlashcardsService) {}

  /** `?due=true` lista só os cartões para revisar agora. */
  @Get()
  list(@CurrentAccount() account: AuthAccount, @Query('due') due?: string) {
    return this.flashcards.list(account, due === 'true');
  }

  @Post()
  @Throttle(ROUTE_LIMITS.flashcardCreate)
  create(
    @CurrentAccount() account: AuthAccount,
    @Body() body: Record<string, unknown>,
  ) {
    return this.flashcards.create(account, body ?? {});
  }

  @Patch(':id')
  update(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.flashcards.update(account, uuid(id), body ?? {});
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
  ) {
    await this.flashcards.remove(account, uuid(id));
  }

  @Post(':id/review')
  @HttpCode(200)
  review(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: { rating?: unknown },
  ) {
    return this.flashcards.review(account, uuid(id), body?.rating);
  }
}
