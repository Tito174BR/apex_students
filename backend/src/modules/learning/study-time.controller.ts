import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { StudyTimeService } from './study-time.service.js';

/** BR-STUDY-011: a Home mostra o tempo; a página de estudo manda um pulso a cada ~30 s. */
@Controller('users/me/study-time')
@UseGuards(AuthGuard)
export class StudyTimeController {
  constructor(private readonly service: StudyTimeService) {}

  @Get()
  status(@CurrentAccount() account: AuthAccount) {
    return this.service.status(account);
  }

  @Post('heartbeat')
  @HttpCode(200)
  heartbeat(
    @CurrentAccount() account: AuthAccount,
    @Body() body: { seconds?: unknown } | undefined,
  ) {
    const seconds = body?.seconds;
    if (
      typeof seconds !== 'number' ||
      !Number.isFinite(seconds) ||
      seconds < 0 ||
      seconds > 600
    )
      throw new BadRequestException('seconds must be a number from 0 to 600');
    return this.service.heartbeat(account, seconds);
  }
}
