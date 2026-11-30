import { describe, expect, it } from 'vitest';
import {
  canManageMembers,
  canWrite,
  normalizeOrganizationName,
  organizationSlug,
} from './organization-policy.js';

describe('organization policy', () => {
  it('keeps viewer read-only', () => {
    expect(canWrite('VIEWER')).toBe(false);
    expect(canWrite('MEMBER')).toBe(true);
    expect(canManageMembers('ADMIN')).toBe(true);
    expect(canManageMembers('MEMBER')).toBe(false);
  });
  it('normalizes names and safe slugs deterministically', () => {
    expect(normalizeOrganizationName('  Escola   Ápice ')).toBe('Escola Ápice');
    expect(organizationSlug('Escola Ápice')).toBe('escola-apice');
  });
});
