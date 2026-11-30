import { Controller, Get, UseGuards } from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { QuestionHeartsService } from './question-hearts.service.js';

@Controller('users/me/ai-hearts')
@UseGuards(AuthGuard)
export class QuestionHeartsController {
  constructor(private readonly hearts: QuestionHeartsService) {}

  /** Corações disponíveis para gerar questões com IA e quando volta o próximo. */
  @Get()
  status(@CurrentAccount() account: AuthAccount) {
    return this.hearts.status(account);
  }
}
