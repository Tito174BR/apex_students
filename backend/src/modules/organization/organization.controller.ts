import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Post,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  ORGANIZATION_REPOSITORY,
  type OrganizationRepository,
} from '../../core/ports/organization-repository.js';
import {
  normalizeOrganizationName,
  organizationSlug,
} from '../../core/organization/organization-policy.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';

@Controller('users/me/organizations')
@UseGuards(AuthGuard)
export class OrganizationController {
  constructor(
    @Inject(ORGANIZATION_REPOSITORY)
    private readonly repository: OrganizationRepository | null,
  ) {}
  @Get() async list(@CurrentAccount() account: AuthAccount) {
    return { items: await this.required().list(account.id, account.role) };
  }
  @Post() async create(
    @CurrentAccount() account: AuthAccount,
    @Body() body: Record<string, unknown>,
  ) {
    try {
      const name = normalizeOrganizationName(body.name);
      return await this.required().create(
        account.id,
        account.role,
        name,
        `${organizationSlug(name)}-${randomUUID().slice(0, 8)}`,
      );
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new BadRequestException(
        error instanceof Error ? error.message : 'invalid organization',
      );
    }
  }
  private required(): OrganizationRepository {
    if (!this.repository)
      throw new ServiceUnavailableException(
        'organization database is unavailable',
      );
    return this.repository;
  }
}
