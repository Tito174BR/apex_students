import {
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { OrganizationMembership } from '../../core/ports/organization-repository.js';
import { ROUTE_LIMITS } from '../../platform/http/throttling.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { CurrentOrganization } from '../organization/current-organization.decorator.js';
import { OrganizationGuard } from '../organization/organization.guard.js';
import { ContentImportService } from './content-import.service.js';
import {
  handle,
  optionalObjective,
  uuid,
} from './content-import.controller.js';
import { DocumentFileMissingError } from '../agent/system-error.js';

/**
 * BR-IMPORT-008: leva um documento da biblioteca do Agent para a trilha pelo mesmo fluxo
 * do "Importar conteúdo", sem reenviar o arquivo. Acompanhar/aplicar/apagar seguem nas
 * rotas de `users/me/content-imports/:id`.
 */
@Controller('agent/documents/:documentId/import')
@UseGuards(AuthGuard, OrganizationGuard)
export class AgentDocumentImportController {
  constructor(private readonly service: ContentImportService) {}

  @Get()
  async latest(
    @CurrentAccount() account: AuthAccount,
    @Param('documentId') documentId: string,
  ) {
    return {
      import: await handle(() =>
        this.service.forAgentDocument(account, uuid(documentId)),
      ),
    };
  }

  @Post()
  @HttpCode(202)
  @Throttle(ROUTE_LIMITS.contentImport)
  start(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() org: OrganizationMembership,
    @Param('documentId') documentId: string,
    @Query('objectiveId') objectiveId?: string,
  ) {
    return handle(async () => {
      try {
        return await this.service.startFromAgentDocument(
          account,
          org,
          uuid(documentId),
          optionalObjective(objectiveId),
        );
      } catch (error) {
        // Documento de outra pessoa ou apagado: não revela qual dos dois.
        if (error instanceof Error && error.message === 'document not found')
          throw new NotFoundException('Documento não encontrado.');
        // Só chega aqui o dono do documento, então dizer que o arquivo sumiu não vaza nada.
        if (error instanceof DocumentFileMissingError)
          throw new NotFoundException({
            code: 'DOCUMENT_FILE_MISSING',
            message: error.message,
          });
        throw error;
      }
    });
  }
}
