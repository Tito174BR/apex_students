import { OneAiCallAtATimeInterceptor } from '../../platform/http/one-ai-call-at-a-time.interceptor.js';
import { Throttle } from '@nestjs/throttler';
import { ROUTE_LIMITS } from '../../platform/http/throttling.js';
import {
  guardTutorMessage,
  optionalAttachment,
  optionalPageSelection,
} from './tutor-input.js';
import { FileInterceptor } from '@nestjs/platform-express';
import { IMPORT_MAX_BYTES } from '../../core/content/content-import.js';
import {
  TutorAttachmentService,
  type AttachmentUpload,
} from './tutor-attachment.service.js';
import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  NotFoundException,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { EmailVerifiedGuard } from '../auth/email-verified.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { PersistentTutorService } from './persistent-tutor.service.js';
import { AiModelService, optionalModel } from './ai-model.service.js';
import { OrganizationGuard } from '../organization/organization.guard.js';
import { CurrentOrganization } from '../organization/current-organization.decorator.js';
import type { OrganizationMembership } from '../../core/ports/organization-repository.js';
import { CurrentSessionId } from '../auth/current-session-id.decorator.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';

@Controller('users/me/conversations')
@UseGuards(AuthGuard, OrganizationGuard)
export class PersistentTutorController {
  constructor(
    private readonly service: PersistentTutorService,
    private readonly aiModels: AiModelService,
    private readonly attachments: TutorAttachmentService,
  ) {}

  /** BR-AI-015: lê o texto do arquivo para o chat; nada é gravado no servidor. */
  @Post('attachments')
  @UseInterceptors(OneAiCallAtATimeInterceptor)
  @HttpCode(200)
  @Throttle(ROUTE_LIMITS.tutorAttachment)
  @UseGuards(EmailVerifiedGuard)
  @UseInterceptors(
    // +1 byte: o arquivo grande recebe a mensagem do serviço, não um 413 genérico.
    FileInterceptor('file', {
      limits: { fileSize: IMPORT_MAX_BYTES + 1, files: 1 },
    }),
  )
  attach(
    @CurrentAccount() account: AuthAccount,
    @UploadedFile() file: AttachmentUpload | undefined,
  ) {
    return this.attachments.read(account, file);
  }

  @Get()
  list(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() organization: OrganizationMembership,
  ) {
    return this.service
      .list(account, organization)
      .then((items) => ({ items }));
  }

  @Post()
  @UseGuards(EmailVerifiedGuard)
  create(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() organization: OrganizationMembership,
    @Body() body: Record<string, unknown>,
  ) {
    const title = shortText(body.title, 'title', 120);
    const context = optionalContext(body.context);
    return this.service.create(account, organization, {
      title,
      ...(context ? { context } : {}),
    });
  }

  @Get(':id/messages')
  async history(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() organization: OrganizationMembership,
    @Param('id') id: string,
  ) {
    const messages = await this.service.history(
      account,
      organization,
      uuid(id),
    );
    if (!messages) throw new NotFoundException('conversation not found');
    return { items: messages };
  }

  @Post(':id/messages')
  @UseInterceptors(OneAiCallAtATimeInterceptor)
  @Throttle(ROUTE_LIMITS.tutorMessage)
  @HttpCode(200)
  @UseGuards(EmailVerifiedGuard)
  async send(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() organization: OrganizationMembership,
    @CurrentSessionId() authSessionId: string,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const message = guardTutorMessage(
      shortText(body.message, 'message', 12_000),
      12_000,
    );
    const context = optionalContext(body.context);
    const selection = optionalPageSelection(body.selection);
    const attachment = optionalAttachment(body.attachment);
    // Só a chave da rota; o Core aceita apenas as de APP_PAGES (BR-AI-014).
    const page =
      typeof body.page === 'string' && /^[a-z-]{1,40}$/.test(body.page)
        ? body.page
        : undefined;
    const models = await this.aiModels.candidates(
      account.plan,
      optionalModel(body.model),
      message,
    );
    try {
      return await this.service.send(
        account,
        organization,
        authSessionId,
        uuid(id),
        message,
        context,
        models,
        selection,
        page,
        attachment,
      );
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (
        error instanceof Error &&
        error.message === 'conversation not found'
      ) {
        throw new NotFoundException(error.message);
      }
      throw new BadGatewayException('AI provider is unavailable');
    }
  }

  @Patch(':id')
  async update(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() organization: OrganizationMembership,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    let changed = false;
    if (body.title !== undefined) {
      changed = await this.service.rename(
        account,
        organization,
        uuid(id),
        shortText(body.title, 'title', 120),
      );
    }
    if (typeof body.archived === 'boolean') {
      changed =
        (await this.service.archive(
          account,
          organization,
          uuid(id),
          body.archived,
        )) || changed;
    }
    if (!changed) throw new NotFoundException('conversation not found');
    return { ok: true };
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() organization: OrganizationMembership,
    @Param('id') id: string,
  ) {
    if (!(await this.service.remove(account, organization, uuid(id)))) {
      throw new NotFoundException('conversation not found');
    }
  }
}

function optionalContext(value: unknown) {
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || value === null) {
    throw new BadRequestException('invalid context');
  }
  const context = value as Record<string, unknown>;
  return {
    ...(context.topicId === undefined
      ? {}
      : { topicId: shortText(context.topicId, 'topicId', 200) }),
    topic: shortText(context.topic, 'topic', 200),
    discipline: shortText(context.discipline, 'discipline', 200),
  };
}

function shortText(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new BadRequestException(`${field} is required`);
  }
  return value.trim();
}

function uuid(value: string): string {
  if (!UUID_PATTERN.test(value))
    throw new BadRequestException('invalid conversation id');
  return value;
}
