import {
  BadGatewayException,
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { MINUTE_MS } from '../../platform/http/throttling.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { AdminGuard } from './admin.guard.js';
import {
  AdminDevinService,
  DevinIntegrationError,
} from './admin-devin.service.js';

@Controller('admin/devin/jobs')
@UseGuards(AuthGuard, AdminGuard)
@Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
export class AdminDevinController {
  constructor(private readonly service: AdminDevinService) {}

  @Post()
  create(@CurrentAccount() account: AuthAccount, @Body() body: unknown) {
    return this.handle(() => this.service.create(account, body));
  }

  @Get()
  async list(
    @CurrentAccount() account: AuthAccount,
    @Query('limit') limit?: string,
  ) {
    return {
      items: await this.handle(() => this.service.list(account, limit)),
    };
  }

  @Get(':id')
  detail(@CurrentAccount() account: AuthAccount, @Param('id') id: string) {
    return this.handle(() => this.service.detail(account, id));
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.handle(() => this.service.cancel(account, id, body));
  }

  private async handle<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof DevinIntegrationError) {
        if (error.code === 'UNAVAILABLE') {
          throw new ServiceUnavailableException(error.message);
        }
        if (error.code === 'NOT_FOUND')
          throw new NotFoundException(error.message);
        if (error.code === 'CONFLICT')
          throw new ConflictException(error.message);
        throw new BadGatewayException(error.message);
      }
      if (error instanceof Error) throw new BadRequestException(error.message);
      throw error;
    }
  }
}
