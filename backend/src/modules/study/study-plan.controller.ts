import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { StudyPlanService } from './study-plan.service.js';

// Plano de estudo da conta (onboarding + objetivos). Controller fino: a
// validação fica em core/study/study-plan.ts.
@Controller('study/plan')
@UseGuards(AuthGuard)
export class StudyPlanController {
  constructor(private readonly plans: StudyPlanService) {}

  @Get()
  find(@CurrentAccount() account: AuthAccount) {
    return this.plans.find(account);
  }

  @Put()
  save(@CurrentAccount() account: AuthAccount, @Body() body: unknown) {
    return this.plans.save(account, body);
  }
}
