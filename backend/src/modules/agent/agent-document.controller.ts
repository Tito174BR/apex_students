import {
  BadGatewayException,
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Logger,
  NotFoundException,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { OrganizationMembership } from '../../core/ports/organization-repository.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { CurrentSessionId } from '../auth/current-session-id.decorator.js';
import { CurrentOrganization } from '../organization/current-organization.decorator.js';
import { OrganizationGuard } from '../organization/organization.guard.js';
import {
  AgentDocumentService,
  type AgentUpload,
} from './agent-document.service.js';
import {
  DOCUMENTS_UNAVAILABLE,
  DocumentFileMissingError,
  DuplicateDocumentError,
  isSystemError,
} from './system-error.js';

@Controller('agent/documents')
@UseGuards(AuthGuard, OrganizationGuard)
export class AgentDocumentController {
  private readonly logger = new Logger(AgentDocumentController.name);
  constructor(private readonly service: AgentDocumentService) {}
  @Get() async list(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() org: OrganizationMembership,
  ) {
    return { items: await this.service.list(account, org) };
  }
  @Get(':id/preview') preview(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() org: OrganizationMembership,
    @Param('id') id: string,
  ) {
    return this.map(() => this.service.preview(account, org, uuid(id)));
  }
  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  upload(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() org: OrganizationMembership,
    @CurrentSessionId() sid: string,
    @UploadedFile() file: AgentUpload | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return this.map(() =>
      this.service.upload(account, org, sid, file, body.visibility),
    );
  }
  @Post('discover') discover(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() org: OrganizationMembership,
    @CurrentSessionId() sid: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.map(() =>
      this.service.discover(account, org, sid, body.url, body.visibility),
    );
  }
  @Post(':id/index') index(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() org: OrganizationMembership,
    @CurrentSessionId() sid: string,
    @Param('id') id: string,
  ) {
    return this.map(() => this.service.index(account, org, sid, uuid(id)));
  }
  @Post(':id/review') review(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() org: OrganizationMembership,
    @CurrentSessionId() sid: string,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.map(() =>
      this.service.review(
        account,
        org,
        sid,
        uuid(id),
        body.decision,
        body.reason,
      ),
    );
  }
  @Post('retrieve') retrieve(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() org: OrganizationMembership,
    @CurrentSessionId() sid: string,
    @Body() body: Record<string, unknown>,
  ) {
    const question = text(body.question, 4096);
    const topK = body.topK === undefined ? 4 : Number(body.topK);
    if (!Number.isInteger(topK) || topK < 1 || topK > 8)
      throw new BadRequestException('invalid topK');
    return this.map(() =>
      this.service.retrieve(account, org, sid, question, topK),
    );
  }
  @Delete(':id') @HttpCode(204) async remove(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() org: OrganizationMembership,
    @CurrentSessionId() sid: string,
    @Param('id') id: string,
  ) {
    if (
      !(await this.map(() => this.service.remove(account, org, sid, uuid(id))))
    )
      throw new NotFoundException('document not found');
  }
  private async map<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof DuplicateDocumentError) {
        throw new ConflictException({
          code: 'DOCUMENT_DUPLICATE',
          message: error.message,
        });
      }
      if (error instanceof DocumentFileMissingError) {
        throw new NotFoundException({
          code: 'DOCUMENT_FILE_MISSING',
          message: error.message,
        });
      }
      if (isSystemError(error)) {
        // O detalhe (endereço, porta) fica só no log do servidor.
        this.logger.error(
          `documentos: ${error instanceof Error ? error.message : 'falha de rede'}`,
        );
        throw new BadGatewayException(DOCUMENTS_UNAVAILABLE);
      }
      const message =
        error instanceof Error ? error.message : 'operation failed';
      if (message.includes('not found')) throw new NotFoundException(message);
      if (
        message.includes('VIEWER') ||
        message.includes('OWNER or ADMIN') ||
        message.includes('differ from the uploader')
      )
        throw new ForbiddenException(message);
      if (message.includes('awaiting review'))
        throw new ConflictException(message);
      if (
        message.includes('RAG') ||
        message.includes('storage') ||
        message.includes('database') ||
        message.includes('index')
      )
        throw new BadGatewayException(message);
      throw new BadRequestException(message);
    }
  }
}
function text(value: unknown, max: number) {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    throw new BadRequestException('question is required');
  return value.trim();
}
function uuid(value: string) {
  if (!UUID_PATTERN.test(value))
    throw new BadRequestException('invalid document id');
  return value;
}
