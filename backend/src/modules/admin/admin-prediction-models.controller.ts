import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  ServiceUnavailableException,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { MINUTE_MS } from '../../platform/http/throttling.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { AdminGuard, PanelAreaOf } from './admin.guard.js';
import {
  AdminPredictionModelsService,
  PredictionModelError,
} from './admin-prediction-models.service.js';

@Controller('admin/prediction-models')
@UseGuards(AuthGuard, AdminGuard)
@PanelAreaOf('ml')
@Throttle({ default: { limit: 10, ttl: MINUTE_MS } })
export class AdminPredictionModelsController {
  constructor(private readonly service: AdminPredictionModelsService) {}

  @Get()
  async list() {
    return { items: await this.handle(() => this.service.list()) };
  }

  @Post()
  train(@CurrentAccount() account: AuthAccount, @Body() body: unknown) {
    return this.handle(() => this.service.train(account, body));
  }

  @Post(':version/promote')
  @HttpCode(204)
  async promote(
    @CurrentAccount() account: AuthAccount,
    @Param('version') version: string,
    @Body() body: unknown,
  ) {
    await this.handle(() => this.service.promote(account, version, body));
  }

  private async handle<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof PredictionModelError) {
        if (error.code === 'UNAVAILABLE')
          throw new ServiceUnavailableException(error.message);
        if (error.code === 'NOT_ENOUGH_DATA')
          throw new UnprocessableEntityException({
            code: error.code,
            message: error.message,
          });
        if (error.code === 'NOT_FOUND')
          throw new NotFoundException(error.message);
        throw new ConflictException(error.message);
      }
      if (error instanceof Error) throw new BadRequestException(error.message);
      throw error;
    }
  }
}
