import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { ROUTE_LIMITS } from '../../platform/http/throttling.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { FeedbackService } from './feedback.service.js';

@Controller('feedback')
@UseGuards(AuthGuard)
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  /** Feedback do beta; não exige e-mail confirmado: quem não consegue confirmar precisa poder avisar. */
  @Post()
  @HttpCode(201)
  @Throttle(ROUTE_LIMITS.feedback)
  submit(
    @CurrentAccount() account: AuthAccount,
    @Body() body: Record<string, unknown>,
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.feedback.submit(account, body ?? {}, userAgent ?? null);
  }
}
