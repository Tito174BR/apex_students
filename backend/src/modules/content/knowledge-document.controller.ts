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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { ContentImportError } from './content-import.service.js';
import {
  KnowledgeDocumentService,
  type UploadedKnowledgeDocument,
} from './knowledge-document.service.js';

@Controller('content/documents')
@UseGuards(AuthGuard)
export class KnowledgeDocumentController {
  constructor(private readonly service: KnowledgeDocumentService) {}

  @Post()
  @UseInterceptors(FileInterceptor('file'))
  submit(
    @CurrentAccount() account: AuthAccount,
    @UploadedFile() file: UploadedKnowledgeDocument | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return this.map(() => this.service.submit(account, file, body));
  }

  @Get()
  async list(
    @CurrentAccount() account: AuthAccount,
    @Query('status') status?: string,
  ) {
    return this.map(async () => ({
      items: await this.service.list(account, status),
    }));
  }

  @Post(':id/review')
  review(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.map(() => this.service.review(account, id, body));
  }

  private async map<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof ContentImportError) {
        if (error.code === 'FORBIDDEN') {
          throw new ForbiddenException(error.message);
        }
        throw new ServiceUnavailableException(error.message);
      }
      if (
        error instanceof Error &&
        error.message.includes('role is required')
      ) {
        throw new ForbiddenException(error.message);
      }
      if (error instanceof Error) throw new BadRequestException(error.message);
      throw error;
    }
  }
}
