import type {
  DevinJob,
  DevinJobRepository,
} from '../../core/ports/devin-job-repository.js';
import type { DevinJobStatus } from '../../core/devin/devin-job.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

type Row = Record<string, unknown>;
const SELECT = `id, requested_by, kind, title, instructions, status,
  remote_session_id, remote_url, remote_status, status_detail, acus_consumed,
  structured_output, pull_requests, error, created_at, updated_at, completed_at`;

export class PostgresDevinJobRepository implements DevinJobRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  create(
    input: Parameters<DevinJobRepository['create']>[0],
  ): Promise<DevinJob> {
    return this.database.runAsUser(input.adminId, 'ADMIN', async (client) => {
      const result = await client.query<Row>(
        `INSERT INTO platform.devin_jobs
           (id, requested_by, kind, title, instructions)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING ${SELECT}`,
        [input.id, input.adminId, input.kind, input.title, input.instructions],
      );
      await client.query(
        `INSERT INTO platform.admin_actions
           (admin_id, action, target_type, target_id, reason)
         VALUES ($1, 'DEVIN_JOB_CREATED', 'DEVIN_JOB', $2, $3)`,
        [input.adminId, input.id, input.reason],
      );
      return mapJob(result.rows[0]!);
    });
  }

  list(adminId: string, limit: number): Promise<DevinJob[]> {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const result = await client.query<Row>(
        `SELECT ${SELECT} FROM platform.devin_jobs
         ORDER BY created_at DESC LIMIT $1`,
        [limit],
      );
      return result.rows.map(mapJob);
    });
  }

  find(adminId: string, id: string): Promise<DevinJob | null> {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const result = await client.query<Row>(
        `SELECT ${SELECT} FROM platform.devin_jobs WHERE id = $1`,
        [id],
      );
      return result.rows[0] ? mapJob(result.rows[0]) : null;
    });
  }

  updateRemote(
    adminId: string,
    id: string,
    patch: Parameters<DevinJobRepository['updateRemote']>[2],
  ): Promise<DevinJob | null> {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const result = await client.query<Row>(
        `UPDATE platform.devin_jobs SET
           status = $2,
           remote_session_id = COALESCE($3, remote_session_id),
           remote_url = COALESCE($4, remote_url),
           remote_status = COALESCE($5, remote_status),
           status_detail = $6,
           acus_consumed = COALESCE($7, acus_consumed),
           structured_output = CASE WHEN $8 THEN $9::jsonb ELSE structured_output END,
           pull_requests = CASE WHEN $10 THEN $11::jsonb ELSE pull_requests END,
           error = $12,
           completed_at = CASE WHEN $13 THEN COALESCE(completed_at, now()) ELSE completed_at END
         WHERE id = $1 RETURNING ${SELECT}`,
        [
          id,
          patch.status,
          patch.remoteSessionId ?? null,
          patch.remoteUrl ?? null,
          patch.remoteStatus ?? null,
          patch.statusDetail ?? null,
          patch.acusConsumed ?? null,
          patch.structuredOutput !== undefined,
          JSON.stringify(patch.structuredOutput ?? null),
          patch.pullRequests !== undefined,
          JSON.stringify(patch.pullRequests ?? []),
          patch.error ?? null,
          patch.completed ?? false,
        ],
      );
      return result.rows[0] ? mapJob(result.rows[0]) : null;
    });
  }

  recordCancellation(
    adminId: string,
    id: string,
    reason: string,
  ): Promise<void> {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      await client.query(
        `INSERT INTO platform.admin_actions
           (admin_id, action, target_type, target_id, reason)
         VALUES ($1, 'DEVIN_JOB_CANCELLED', 'DEVIN_JOB', $2, $3)`,
        [adminId, id, reason],
      );
    });
  }
}

function mapJob(row: Row): DevinJob {
  return {
    id: String(row.id),
    requestedBy: nullableString(row.requested_by),
    kind: row.kind as DevinJob['kind'],
    title: String(row.title),
    instructions: String(row.instructions),
    status: row.status as DevinJobStatus,
    remoteSessionId: nullableString(row.remote_session_id),
    remoteUrl: nullableString(row.remote_url),
    remoteStatus: nullableString(row.remote_status),
    statusDetail: nullableString(row.status_detail),
    acusConsumed: Number(row.acus_consumed ?? 0),
    structuredOutput: isRecord(row.structured_output)
      ? row.structured_output
      : null,
    pullRequests: Array.isArray(row.pull_requests)
      ? (row.pull_requests as DevinJob['pullRequests'])
      : [],
    error: nullableString(row.error),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    completedAt: row.completed_at ? iso(row.completed_at) : null,
  };
}

function iso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' && value.length ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
