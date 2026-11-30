export type OrganizationRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';

export function normalizeOrganizationName(value: unknown): string {
  if (typeof value !== 'string')
    throw new Error('organization name is required');
  const name = value.trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 120)
    throw new Error('organization name must have 2 to 120 characters');
  return name;
}

export function organizationSlug(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  if (!slug) throw new Error('organization name cannot produce a valid slug');
  return slug;
}

export function canWrite(role: OrganizationRole): boolean {
  return role !== 'VIEWER';
}

export function canManageMembers(role: OrganizationRole): boolean {
  return role === 'OWNER' || role === 'ADMIN';
}
