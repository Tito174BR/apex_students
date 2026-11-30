import { Controller, Get, UseGuards } from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { AiUsageService } from './ai-usage.service.js';

@Controller('users/me/ai-usage')
@UseGuards(AuthGuard)
export class AiUsageController {
  constructor(private readonly usage: AiUsageService) {}

  /** Quanto do orçamento mensal de tokens e do limite diário a conta já usou. */
  @Get()
  status(@CurrentAccount() account: AuthAccount) {
    return this.usage.status(account);
  }
}
