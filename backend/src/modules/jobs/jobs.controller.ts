import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import {
  JOB_QUEUE,
  type JobQueue,
  type JobScope,
} from '../../core/ports/job-queue.js';
import type { OrganizationMembership } from '../../core/ports/organization-repository.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { CurrentOrganization } from '../organization/current-organization.decorator.js';
import { OrganizationGuard } from '../organization/organization.guard.js';

@Controller('jobs')
@UseGuards(AuthGuard, OrganizationGuard)
export class JobsController {
  constructor(@Inject(JOB_QUEUE) private readonly jobs: JobQueue | null) {}

  @Get()
  async list(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() organization: OrganizationMembership,
    @Query('limit') rawLimit?: string,
  ) {
    const limit = rawLimit === undefined ? 50 : Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100)
      throw new BadRequestException('invalid job limit');
    return {
      items: await this.queue().list(scope(account, organization), limit),
    };
  }

  @Get('metrics')
  metrics(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() organization: OrganizationMembership,
  ) {
    return this.queue().metrics(scope(account, organization));
  }

  @Get(':id')
  async get(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() organization: OrganizationMembership,
    @Param('id') id: string,
  ) {
    const job = await this.queue().get(scope(account, organization), uuid(id));
    if (!job) throw new NotFoundException('job not found');
    return job;
  }

  @Delete(':id')
  async cancel(
    @CurrentAccount() account: AuthAccount,
    @CurrentOrganization() organization: OrganizationMembership,
    @Param('id') id: string,
  ) {
    const job = await this.queue().cancel(
      scope(account, organization),
      uuid(id),
    );
    if (!job) throw new NotFoundException('job not found');
    return job;
  }

  private queue(): JobQueue {
    if (!this.jobs) throw new Error('job database unavailable');
    return this.jobs;
  }
}

function scope(
  account: AuthAccount,
  organization: OrganizationMembership,
): JobScope {
  return {
    userId: account.id,
    accountRole: account.role,
    organizationId: organization.id,
  };
}

function uuid(value: string): string {
  if (!UUID_PATTERN.test(value))
    throw new BadRequestException('invalid job id');
  return value;
}
