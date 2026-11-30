import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  AGENT_MEMORY_REPOSITORY,
  type AgentMemoryRepository,
  type MemoryVisibility,
} from '../../core/ports/agent-memory-repository.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { OrganizationMembership } from '../../core/ports/organization-repository.js';
import { canWrite } from '../../core/organization/organization-policy.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { CurrentOrganization } from '../organization/current-organization.decorator.js';
import { OrganizationGuard } from '../organization/organization.guard.js';

@Controller('agent/memories')
@UseGuards(AuthGuard, OrganizationGuard)
export class AgentMemoryController {
  constructor(
    @Inject(AGENT_MEMORY_REPOSITORY)
    private readonly repository: AgentMemoryRepository | null,
  ) {}
  @Get() async list(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() org: OrganizationMembership,
    @Query('q') q?: string,
  ) {
    return {
      items: await this.required().list({
        userId: account.id,
        accountRole: account.role,
        organizationId: org.id,
        ...(q?.trim() ? { query: q.trim().slice(0, 200) } : {}),
      }),
    };
  }
  @Post() create(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() org: OrganizationMembership,
    @Body() body: Record<string, unknown>,
  ) {
    if (!canWrite(org.role))
      throw new ForbiddenException('viewer cannot create memories');
    if (
      typeof body.content !== 'string' ||
      !body.content.trim() ||
      body.content.length > 8000
    )
      throw new BadRequestException('invalid memory content');
    const visibility = body.visibility ?? 'PRIVATE';
    if (visibility !== 'PRIVATE' && visibility !== 'ORGANIZATION')
      throw new BadRequestException('invalid memory visibility');
    return this.required().create({
      userId: account.id,
      accountRole: account.role,
      organizationId: org.id,
      content: body.content.trim(),
      visibility: visibility as MemoryVisibility,
    });
  }
  @Delete(':id') @HttpCode(204) async remove(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() org: OrganizationMembership,
    @Param('id') id: string,
  ) {
    if (
      !/^[0-9a-f-]{36}$/i.test(id) ||
      !(await this.required().remove({
        userId: account.id,
        accountRole: account.role,
        organizationId: org.id,
        id,
      }))
    )
      throw new NotFoundException('memory not found');
  }
  private required() {
    if (!this.repository)
      throw new Error('agent memory database is unavailable');
    return this.repository;
  }
}
