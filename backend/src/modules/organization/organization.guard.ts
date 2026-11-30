import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  ORGANIZATION_REPOSITORY,
  type OrganizationMembership,
  type OrganizationRepository,
} from '../../core/ports/organization-repository.js';
import type { AuthenticatedRequest } from '../auth/auth.guard.js';

export interface OrganizationRequest extends AuthenticatedRequest {
  organization: OrganizationMembership;
}

@Injectable()
export class OrganizationGuard implements CanActivate {
  constructor(
    @Inject(ORGANIZATION_REPOSITORY)
    private readonly organizations: OrganizationRepository | null,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<OrganizationRequest & Request>();
    const requested = request.headers['x-organization-id'];
    if (!this.organizations || typeof requested !== 'string')
      throw new ForbiddenException('active organization is required');
    const membership = await this.organizations.findMembership(
      request.authAccount.id,
      request.authAccount.role,
      requested,
    );
    if (!membership)
      throw new ForbiddenException('organization membership is required');
    request.organization = membership;
    return true;
  }
}
