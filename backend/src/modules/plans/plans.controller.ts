import {
  Controller,
  Get,
  Inject,
  ServiceUnavailableException,
  Req,
  BadRequestException,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import { PlansRepository } from './plans.repository.js';
import { PlanUsageRepository } from './plan-usage.repository.js';

@Controller()
export class PlansController {
  constructor(
    @Inject(PlansRepository) private readonly plans: PlansRepository,
    @Inject(AuthContextRepository) private readonly auth: AuthContextRepository,
    @Inject(PlanUsageRepository) private readonly usage: PlanUsageRepository,
  ) {}

  @Get('plans')
  async list() {
    if (!this.plans.available) throw this.databaseUnavailable();
    return { items: await this.plans.list() };
  }

  @Get('users/me/plan')
  async current(@Req() request: Request) {
    if (!this.plans.available || !this.auth.available)
      throw this.databaseUnavailable();
    const context = await this.auth.findByToken(readSessionToken(request));
    if (!context) throw new BadRequestException('no active session');
    const plan = await this.plans.findForUser(context.user.id);
    if (!plan) throw new BadRequestException('plan not found');
    return plan;
  }

  @Get('users/me/ai-usage')
  async aiUsage(@Req() request: Request) {
    const userId = await this.userId(request);
    const usage = await this.usage.findForUser(userId);
    if (!usage) throw new BadRequestException('plan not found');
    return usage;
  }

  private async userId(request: Request): Promise<string> {
    if (!this.plans.available || !this.auth.available || !this.usage.available)
      throw this.databaseUnavailable();
    const context = await this.auth.findByToken(readSessionToken(request));
    if (!context) throw new BadRequestException('no active session');
    return context.user.id;
  }

  private databaseUnavailable(): ServiceUnavailableException {
    return new ServiceUnavailableException('database is not configured');
  }
}

function readSessionToken(request: Request): string {
  const cookie = request.headers.cookie
    ?.split(';')
    .find((item) => item.trim().startsWith('apex_session='));
  return cookie?.trim().slice('apex_session='.length) || '';
}
