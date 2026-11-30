import type {
  AgentMemory,
  AgentMemoryRepository,
} from '../../core/ports/agent-memory-repository.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

interface Row {
  id: string;
  content: string;
  visibility: AgentMemory['visibility'];
  origin: string;
  created_at: Date | string;
  updated_at: Date | string;
  expires_at: Date | string | null;
}
export class PostgresAgentMemoryRepository implements AgentMemoryRepository {
  constructor(private readonly database: RlsDatabaseContext) {}
  list(input: Parameters<AgentMemoryRepository['list']>[0]) {
    return this.database.runAsTenant(
      input.userId,
      input.accountRole,
      input.organizationId,
      async (client) => {
        const result = await client.query<Row>(
          `SELECT id, content, visibility, origin, created_at, updated_at, expires_at
        FROM agent.memories WHERE organization_id = $1 AND deleted_at IS NULL
          AND (expires_at IS NULL OR expires_at > now()) AND ($2::text IS NULL OR content ILIKE '%' || $2 || '%')
        ORDER BY updated_at DESC LIMIT 100`,
          [input.organizationId, input.query ?? null],
        );
        return result.rows.map(map);
      },
    );
  }
  create(input: Parameters<AgentMemoryRepository['create']>[0]) {
    return this.database.runAsTenant(
      input.userId,
      input.accountRole,
      input.organizationId,
      async (client) => {
        const result = await client.query<Row>(
          `INSERT INTO agent.memories(organization_id, owner_user_id, content, visibility, origin)
        VALUES ($1, $2, $3, $4::agent.visibility, 'USER_EXPLICIT') RETURNING id, content, visibility, origin, created_at, updated_at, expires_at`,
          [input.organizationId, input.userId, input.content, input.visibility],
        );
        const row = result.rows[0];
        if (!row) throw new Error('failed to create memory');
        return map(row);
      },
    );
  }
  remove(input: Parameters<AgentMemoryRepository['remove']>[0]) {
    return this.database.runAsTenant(
      input.userId,
      input.accountRole,
      input.organizationId,
      async (client) => {
        const result = await client.query(
          `UPDATE agent.memories SET deleted_at = now() WHERE id = $1 AND organization_id = $2 AND owner_user_id = $3 AND deleted_at IS NULL`,
          [input.id, input.organizationId, input.userId],
        );
        return result.rowCount > 0;
      },
    );
  }
}
function map(row: Row): AgentMemory {
  return {
    id: row.id,
    content: row.content,
    visibility: row.visibility,
    origin: row.origin,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    expiresAt: row.expires_at ? iso(row.expires_at) : null,
  };
}
function iso(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}
