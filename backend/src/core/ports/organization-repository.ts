import type { AccountRole } from './auth-repository.js';
import type { OrganizationRole } from '../organization/organization-policy.js';

export interface OrganizationMembership {
  id: string;
  name: string;
  slug: string;
  role: OrganizationRole;
}

export interface OrganizationRepository {
  list(
    userId: string,
    accountRole: AccountRole,
  ): Promise<OrganizationMembership[]>;
  create(
    userId: string,
    accountRole: AccountRole,
    name: string,
    slug: string,
  ): Promise<OrganizationMembership>;
  findMembership(
    userId: string,
    accountRole: AccountRole,
    organizationId: string,
  ): Promise<OrganizationMembership | null>;
}

export const ORGANIZATION_REPOSITORY = Symbol('ORGANIZATION_REPOSITORY');
