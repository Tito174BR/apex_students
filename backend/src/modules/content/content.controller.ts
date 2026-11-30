import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import {
  ContentImportError,
  ContentImportService,
} from './content-import.service.js';

@Controller('content/imports')
@UseGuards(AuthGuard)
export class ContentController {
  constructor(private readonly service: ContentImportService) {}

  @Get()
  async list(
    @CurrentAccount() account: AuthAccount,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('q') search?: string,
  ) {
    try {
      return await this.service.list(account, { status, page, search });
    } catch (error) {
      if (error instanceof ContentImportError) {
        if (error.code === 'FORBIDDEN') {
          throw new ForbiddenException(error.message);
        }
        throw new ServiceUnavailableException(error.message);
      }
      if (error instanceof Error) throw new BadRequestException(error.message);
      throw error;
    }
  }

  @Post()
  async submit(@CurrentAccount() account: AuthAccount, @Body() body: unknown) {
    try {
      return await this.service.submit(account, body);
    } catch (error) {
      if (error instanceof ContentImportError) {
        if (error.code === 'FORBIDDEN') {
          throw new ForbiddenException(error.message);
        }
        throw new ServiceUnavailableException(error.message);
      }
      if (error instanceof Error) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  @Post(':id/review')
  async review(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    try {
      return await this.service.review(account, id, body);
    } catch (error) {
      if (error instanceof ContentImportError) {
        if (error.code === 'FORBIDDEN') {
          throw new ForbiddenException(error.message);
        }
        throw new ServiceUnavailableException(error.message);
      }
      if (error instanceof Error) {
        if (error.message.includes('role is required')) {
          throw new ForbiddenException(error.message);
        }
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}
