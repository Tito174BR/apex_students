import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
  ServiceUnavailableException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import {
  IMPORT_MAX_BYTES,
  ImportRuleError,
} from '../../core/content/content-import.js';
import { PersonalRuleError } from '../../core/content/personal-topic.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { ROUTE_LIMITS } from '../../platform/http/throttling.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import {
  ContentImportService,
  type ImportUpload,
} from './content-import.service.js';
import { StudentLearningError } from './student-learning.service.js';

@Controller('users/me/content-imports')
@UseGuards(AuthGuard)
export class ContentImportController {
  constructor(private readonly service: ContentImportService) {}

  @Post()
  @HttpCode(202)
  @Throttle(ROUTE_LIMITS.contentImport)
  @UseInterceptors(
    // +1 byte: o arquivo grande chega ao Core e recebe a mensagem da regra, não um 413 genérico.
    FileInterceptor('file', {
      limits: { fileSize: IMPORT_MAX_BYTES + 1, files: 1 },
    }),
  )
  start(
    @CurrentAccount() account: AuthAccount,
    @UploadedFile() file: ImportUpload | undefined,
    @Query('objectiveId') objectiveId?: string,
  ) {
    return handle(() =>
      this.service.start(account, file, optionalObjective(objectiveId)),
    );
  }

  @Get()
  list(@CurrentAccount() account: AuthAccount) {
    return handle(() => this.service.listMine(account));
  }

  /** BR-IMPORT-006: "Sugerir ao catálogo", com consentimento explícito. */
  @Post(':id/suggestion')
  @HttpCode(200)
  suggest(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: { consent?: unknown },
  ) {
    if (body?.consent !== true) {
      throw new BadRequestException(
        'Confirme que concorda em mostrar os títulos à equipe.',
      );
    }
    return handle(() => this.service.suggest(account, uuid(id)));
  }

  @Delete(':id')
  @HttpCode(204)
  async erase(@CurrentAccount() account: AuthAccount, @Param('id') id: string) {
    await handle(() => this.service.erase(account, uuid(id)));
  }

  @Delete(':id/suggestion')
  @HttpCode(204)
  async withdraw(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
  ) {
    await handle(() => this.service.withdraw(account, uuid(id)));
  }

  @Get(':id')
  @Throttle(ROUTE_LIMITS.contentImportStatus)
  get(@CurrentAccount() account: AuthAccount, @Param('id') id: string) {
    return handle(() => this.service.get(account, uuid(id)));
  }

  @Post(':id/apply')
  @HttpCode(200)
  apply(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: { topicIds?: unknown },
    @Query('objectiveId') objectiveId?: string,
  ) {
    return handle(() =>
      this.service.apply(
        account,
        uuid(id),
        optionalObjective(objectiveId),
        optionalTopicIds(body?.topicIds),
      ),
    );
  }
}

export async function handle<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof ImportRuleError) {
      if (error.code === 'IMPORT_DAILY_LIMIT') {
        throw new HttpException(
          { statusCode: 429, code: error.code, message: error.message },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (
        error.code === 'IMPORT_IN_PROGRESS' ||
        error.code === 'IMPORT_SUGGESTION_LIMIT'
      ) {
        throw new ConflictException({
          code: error.code,
          message: error.message,
        });
      }
      throw new BadRequestException({
        code: error.code,
        message: error.message,
      });
    }
    if (error instanceof PersonalRuleError) {
      if (error.code === 'PERSONAL_NAME_INVALID') {
        throw new BadRequestException({
          code: error.code,
          message: error.message,
        });
      }
      if (error.code === 'RESEARCH_MONTHLY_LIMIT') {
        throw new HttpException(
          { statusCode: 429, code: error.code, message: error.message },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (error.code === 'RESEARCH_UNAVAILABLE') {
        throw new ServiceUnavailableException({
          code: error.code,
          message: error.message,
        });
      }
      throw new ConflictException({ code: error.code, message: error.message });
    }
    if (error instanceof StudentLearningError) {
      if (error.code === 'UNAVAILABLE')
        throw new ServiceUnavailableException(error.message);
      if (error.code === 'NOT_FOUND')
        throw new NotFoundException(error.message);
      throw new ConflictException(error.message);
    }
    throw error;
  }
}

export function uuid(value: string): string {
  if (!UUID_PATTERN.test(value))
    throw new NotFoundException('Importação não encontrada.');
  return value;
}

export function optionalObjective(
  value: string | undefined,
): string | undefined {
  if (value === undefined) return undefined;
  if (!UUID_PATTERN.test(value))
    throw new BadRequestException('objectiveId must be a UUID');
  return value;
}

function optionalTopicIds(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  if (
    !Array.isArray(value) ||
    value.length > 200 ||
    value.some((id) => typeof id !== 'string' || !UUID_PATTERN.test(id))
  ) {
    throw new BadRequestException('topicIds must be a list of UUIDs');
  }
  return value as string[];
}
