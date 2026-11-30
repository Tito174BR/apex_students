import type { AccountRole } from '../../core/ports/auth-repository.js';
import type {
  OrganizationMembership,
  OrganizationRepository,
} from '../../core/ports/organization-repository.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

interface Row {
  id: string;
  name: string;
  slug: string;
  role: OrganizationMembership['role'];
}

export class PostgresOrganizationRepository implements OrganizationRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  list(
    userId: string,
    accountRole: AccountRole,
  ): Promise<OrganizationMembership[]> {
    return this.database.runAsUser(
      userId,
      accountRole,
      async (client) =>
        (
          await client.query<Row>(
            `SELECT o.id, o.name, o.slug, m.role
         FROM identity.organizations o
         JOIN identity.organization_members m ON m.organization_id = o.id
        WHERE m.user_id = $1 AND m.status = 'ACTIVE' AND o.deleted_at IS NULL
        ORDER BY o.name`,
            [userId],
          )
        ).rows,
    );
  }

  create(
    userId: string,
    accountRole: AccountRole,
    name: string,
    slug: string,
  ): Promise<OrganizationMembership> {
    return this.database.runAsUser(userId, accountRole, async (client) => {
      const created = await client.query<{ id: string }>(
        `INSERT INTO identity.organizations(name, slug, created_by) VALUES ($1, $2, $3) RETURNING id`,
        [name, slug, userId],
      );
      const id = created.rows[0]?.id;
      if (!id) throw new Error('failed to create organization');
      await client.query(
        `INSERT INTO identity.organization_members(organization_id, user_id, role) VALUES ($1, $2, 'OWNER')`,
        [id, userId],
      );
      return { id, name, slug, role: 'OWNER' };
    });
  }

  findMembership(
    userId: string,
    accountRole: AccountRole,
    organizationId: string,
  ): Promise<OrganizationMembership | null> {
    return this.database.runAsTenant(
      userId,
      accountRole,
      organizationId,
      async (client) => {
        const result = await client.query<Row>(
          `SELECT o.id, o.name, o.slug, m.role
           FROM identity.organizations o JOIN identity.organization_members m ON m.organization_id = o.id
          WHERE o.id = $1 AND m.user_id = $2 AND m.status = 'ACTIVE' AND o.deleted_at IS NULL`,
          [organizationId, userId],
        );
        return result.rows[0] ?? null;
      },
    );
  }
}
