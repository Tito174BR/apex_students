import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  ServiceUnavailableException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { IMPORT_MAX_BYTES } from '../../core/content/content-import.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { isUuid } from '../../core/shared/uuid.js';
import { ROUTE_LIMITS } from '../../platform/http/throttling.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import {
  CatalogResearchService,
  type ResearchUpload,
} from './catalog-research.service.js';
import { ContentImportError } from './content-import.service.js';

/** Pesquisa automática de catálogo pelo painel (BR-CONTENT-013). */
@Controller('content/research')
@UseGuards(AuthGuard)
export class CatalogResearchController {
  constructor(private readonly service: CatalogResearchService) {}

  @Get()
  @Throttle(ROUTE_LIMITS.contentImportStatus)
  list(@CurrentAccount() account: AuthAccount) {
    return mapContentError(() => this.service.list(account));
  }

  @Post()
  @Throttle(ROUTE_LIMITS.contentImport)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: IMPORT_MAX_BYTES, files: 1 },
    }),
  )
  start(
    @CurrentAccount() account: AuthAccount,
    @Body() body: unknown,
    @UploadedFile() file: ResearchUpload | undefined,
  ) {
    return mapContentError(() => this.service.start(account, body, file));
  }

  @Post('batch')
  @Throttle(ROUTE_LIMITS.contentImport)
  startBatch(@CurrentAccount() account: AuthAccount, @Body() body: unknown) {
    return mapContentError(() => this.service.startBatch(account, body));
  }

  @Delete(':id')
  async cancel(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
  ) {
    if (!isUuid(id)) throw new BadRequestException('invalid job id');
    const job = await mapContentError(() => this.service.cancel(account, id));
    if (!job) throw new NotFoundException('research job not found');
    return job;
  }
}

export async function mapContentError<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ContentImportError) {
      if (error.code === 'FORBIDDEN')
        throw new ForbiddenException(error.message);
      throw new ServiceUnavailableException(error.message);
    }
    if (error instanceof Error) throw new BadRequestException(error.message);
    throw error;
  }
}
