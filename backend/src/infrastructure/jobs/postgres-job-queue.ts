import {
  normalizeProgress,
  retryDelayMs,
  safeJobError,
} from '../../core/jobs/job-policy.js';
import type {
  JobMetrics,
  JobOptions,
  JobQueue,
  JobScope,
  PublicJob,
  QueuedJob,
} from '../../core/ports/job-queue.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import type { RawSqlClient } from '../../platform/database/rls-database-context.js';

interface JobRow {
  id: string;
  queue_name: string;
  job_type: string;
  organization_id: string | null;
  owner_user_id: string | null;
  aggregate_type: string;
  aggregate_id: string;
  payload: Record<string, unknown>;
  status: QueuedJob['status'];
  attempts: number;
  max_attempts: number;
  timeout_ms: number;
  progress: number;
  progress_message: string | null;
  result: Record<string, unknown> | null;
  available_at: Date | string;
  started_at: Date | string | null;
  finished_at: Date | string | null;
  cancel_requested_at: Date | string | null;
  dead_lettered_at: Date | string | null;
  last_error: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

const COLUMNS = `id, queue_name, job_type, organization_id, owner_user_id,
  aggregate_type, aggregate_id, payload, status, attempts, max_attempts,
  timeout_ms, progress, progress_message, result, available_at, started_at,
  finished_at, cancel_requested_at, dead_lettered_at, last_error, created_at, updated_at`;

export class PostgresJobQueue implements JobQueue {
  constructor(private readonly database: RlsDatabaseContext) {}

  enqueue<T>(
    name: string,
    payload: T,
    options: JobOptions,
  ): Promise<PublicJob> {
    const queueName = options.queueName ?? 'rag';
    return this.userScope(options, async (client) => {
      const row = (
        await client.query<JobRow>(
          `INSERT INTO platform.outbox_jobs (
             queue_name, job_type, organization_id, owner_user_id,
             aggregate_type, aggregate_id, payload, idempotency_key,
             max_attempts, timeout_ms, priority, available_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,
             now() + ($12::integer * interval '1 millisecond'))
           ON CONFLICT (queue_name, job_type, organization_id, owner_user_id, idempotency_key)
             WHERE idempotency_key IS NOT NULL AND status IN ('PENDING','PROCESSING')
           DO UPDATE SET id=platform.outbox_jobs.id
           RETURNING ${COLUMNS}`,
          [
            queueName,
            name,
            options.organizationId,
            options.userId,
            options.aggregateType,
            options.aggregateId,
            JSON.stringify(payload),
            options.idempotencyKey ?? null,
            boundedInteger(options.maxAttempts, 5, 1, 20),
            boundedInteger(options.timeoutMs, 330_000, 1_000, 900_000),
            boundedInteger(options.priority, 0, -100, 100),
            boundedInteger(options.delayMs, 0, 0, 86_400_000),
          ],
        )
      ).rows[0];
      if (!row) throw new Error('failed to enqueue job');
      return publicJob(mapJob(row));
    });
  }

  list(scope: JobScope, limit = 50): Promise<PublicJob[]> {
    return this.userScope(scope, async (client) =>
      (
        await client.query<JobRow>(
          `SELECT ${COLUMNS} FROM platform.outbox_jobs
            WHERE organization_id=$1 AND owner_user_id=$2
            ORDER BY created_at DESC LIMIT $3`,
          [
            scope.organizationId,
            scope.userId,
            boundedInteger(limit, 50, 1, 100),
          ],
        )
      ).rows.map((row) => publicJob(mapJob(row))),
    );
  }

  get(scope: JobScope, jobId: string): Promise<PublicJob | null> {
    return this.userScope(scope, async (client) => {
      const row = (
        await client.query<JobRow>(
          `SELECT ${COLUMNS} FROM platform.outbox_jobs
            WHERE id=$1 AND organization_id=$2 AND owner_user_id=$3`,
          [jobId, scope.organizationId, scope.userId],
        )
      ).rows[0];
      return row ? publicJob(mapJob(row)) : null;
    });
  }

  cancel(scope: JobScope, jobId: string): Promise<PublicJob | null> {
    return this.userScope(scope, async (client) => {
      const row = (
        await client.query<JobRow>(
          `UPDATE platform.outbox_jobs SET
             cancel_requested_at=COALESCE(cancel_requested_at,now()),
             status=CASE WHEN status='PENDING' THEN 'CANCELLED'::platform.job_status ELSE status END,
             finished_at=CASE WHEN status='PENDING' THEN now() ELSE finished_at END,
             progress_message=CASE WHEN status='PENDING' THEN 'Cancelado pelo usuário' ELSE progress_message END
            WHERE id=$1 AND organization_id=$2 AND owner_user_id=$3
              AND status IN ('PENDING','PROCESSING')
            RETURNING ${COLUMNS}`,
          [jobId, scope.organizationId, scope.userId],
        )
      ).rows[0];
      if (row) return publicJob(mapJob(row));
      return this.get(scope, jobId);
    });
  }

  metrics(scope: JobScope): Promise<JobMetrics> {
    return this.userScope(scope, async (client) => {
      const row = (
        await client.query<{
          pending: string;
          processing: string;
          completed: string;
          failed: string;
          cancelled: string;
          dead_letter: string;
          oldest_pending_seconds: string;
          average_runtime_seconds: string | null;
        }>(
          `SELECT
             count(*) FILTER (WHERE status='PENDING')::text AS pending,
             count(*) FILTER (WHERE status='PROCESSING')::text AS processing,
             count(*) FILTER (WHERE status='COMPLETED')::text AS completed,
             count(*) FILTER (WHERE status='FAILED')::text AS failed,
             count(*) FILTER (WHERE status='CANCELLED')::text AS cancelled,
             count(*) FILTER (WHERE dead_lettered_at IS NOT NULL)::text AS dead_letter,
             COALESCE(EXTRACT(epoch FROM now()-min(created_at) FILTER (WHERE status='PENDING')),0)::text AS oldest_pending_seconds,
             avg(EXTRACT(epoch FROM finished_at-started_at)) FILTER (
               WHERE status='COMPLETED' AND started_at IS NOT NULL AND finished_at IS NOT NULL
             )::text AS average_runtime_seconds
           FROM platform.outbox_jobs WHERE organization_id=$1 AND owner_user_id=$2`,
          [scope.organizationId, scope.userId],
        )
      ).rows[0];
      const pending = integer(row?.pending);
      const average = nullableNumber(row?.average_runtime_seconds);
      return {
        pending,
        processing: integer(row?.processing),
        completed: integer(row?.completed),
        failed: integer(row?.failed),
        cancelled: integer(row?.cancelled),
        deadLetter: integer(row?.dead_letter),
        oldestPendingSeconds: Math.max(
          0,
          Math.round(number(row?.oldest_pending_seconds)),
        ),
        estimatedWaitSeconds:
          average === null ? null : Math.max(0, Math.round(pending * average)),
      };
    });
  }

  claim(
    workerId: string,
    queueName: string,
    leaseMs: number,
  ): Promise<QueuedJob | null> {
    return this.database.runAsWorker(async (client) => {
      await client.query(
        `UPDATE platform.outbox_jobs SET status='PENDING', locked_at=NULL, locked_by=NULL,
           lease_expires_at=NULL, progress_message='Retomando após expiração do worker'
          WHERE queue_name=$1 AND status='PROCESSING' AND lease_expires_at < now()
            AND cancel_requested_at IS NULL`,
        [queueName],
      );
      await client.query(
        `UPDATE platform.outbox_jobs SET status='CANCELLED', finished_at=now(),
           locked_at=NULL, locked_by=NULL, lease_expires_at=NULL,
           progress_message='Cancelado pelo usuário'
          WHERE queue_name=$1 AND status='PROCESSING' AND lease_expires_at < now()
            AND cancel_requested_at IS NOT NULL`,
        [queueName],
      );
      const row = (
        await client.query<JobRow>(
          `WITH next_job AS (
             SELECT id FROM platform.outbox_jobs
              WHERE queue_name=$1 AND status='PENDING' AND available_at<=now()
                AND cancel_requested_at IS NULL
              ORDER BY priority DESC, available_at, created_at
              FOR UPDATE SKIP LOCKED LIMIT 1
           )
           UPDATE platform.outbox_jobs j SET status='PROCESSING', attempts=j.attempts+1,
             locked_at=now(), locked_by=$2, lease_expires_at=now()+($3::integer*interval '1 millisecond'),
             started_at=COALESCE(j.started_at,now()), progress=GREATEST(j.progress,1),
             progress_message='Processamento iniciado'
           FROM next_job WHERE j.id=next_job.id RETURNING j.*`,
          [
            queueName,
            workerId,
            boundedInteger(leaseMs, 360_000, 5_000, 900_000),
          ],
        )
      ).rows[0];
      return row ? mapJob(row) : null;
    });
  }

  progress(
    workerId: string,
    jobId: string,
    progress: number,
    message?: string,
  ): Promise<void> {
    return this.database.runAsWorker(async (client) => {
      await client.query(
        `UPDATE platform.outbox_jobs SET progress=$3,
           progress_message=COALESCE($4,progress_message), locked_at=now()
          WHERE id=$1 AND locked_by=$2 AND status='PROCESSING'`,
        [
          jobId,
          workerId,
          normalizeProgress(progress),
          message?.slice(0, 300) ?? null,
        ],
      );
    });
  }

  isCancellationRequested(workerId: string, jobId: string): Promise<boolean> {
    return this.database.runAsWorker(async (client) => {
      const row = (
        await client.query<{ cancelled: boolean }>(
          `SELECT cancel_requested_at IS NOT NULL AS cancelled
             FROM platform.outbox_jobs WHERE id=$1 AND locked_by=$2`,
          [jobId, workerId],
        )
      ).rows[0];
      return row?.cancelled ?? true;
    });
  }

  complete(
    workerId: string,
    jobId: string,
    result: Record<string, unknown> = {},
  ): Promise<void> {
    return this.database.runAsWorker(async (client) => {
      await client.query(
        `UPDATE platform.outbox_jobs SET
           status='COMPLETED', progress=100, progress_message='Concluído',
           result=$3::jsonb,
           finished_at=now(), locked_at=NULL, locked_by=NULL, lease_expires_at=NULL
          WHERE id=$1 AND locked_by=$2 AND status='PROCESSING'`,
        [jobId, workerId, JSON.stringify(result)],
      );
    });
  }

  fail(
    workerId: string,
    job: QueuedJob,
    error: unknown,
    retry = true,
  ): Promise<'RETRY' | 'DEAD_LETTER' | 'CANCELLED'> {
    return this.database.runAsWorker(async (client) => {
      const cancelled = await this.cancelled(client, workerId, job.id);
      const exhausted = !retry || job.attempts >= job.maxAttempts;
      const outcome = cancelled
        ? 'CANCELLED'
        : exhausted
          ? 'DEAD_LETTER'
          : 'RETRY';
      await client.query(
        `UPDATE platform.outbox_jobs SET
           status=$3::platform.job_status,
           available_at=CASE WHEN $3='PENDING' THEN now()+($4::integer*interval '1 millisecond') ELSE available_at END,
           finished_at=CASE WHEN $3='PENDING' THEN NULL ELSE now() END,
           dead_lettered_at=CASE WHEN $3='FAILED' THEN now() ELSE dead_lettered_at END,
           last_error=$5, progress_message=$6,
           locked_at=NULL, locked_by=NULL, lease_expires_at=NULL
          WHERE id=$1 AND locked_by=$2 AND status='PROCESSING'`,
        [
          job.id,
          workerId,
          cancelled ? 'CANCELLED' : exhausted ? 'FAILED' : 'PENDING',
          retryDelayMs(job.attempts),
          safeJobError(error),
          cancelled
            ? 'Cancelado pelo usuário'
            : exhausted
              ? 'Falha permanente; enviado para dead-letter'
              : `Nova tentativa agendada (${job.attempts}/${job.maxAttempts})`,
        ],
      );
      return outcome;
    });
  }

  private async cancelled(
    client: RawSqlClient,
    workerId: string,
    jobId: string,
  ) {
    const row = (
      await client.query<{ cancelled: boolean }>(
        `SELECT cancel_requested_at IS NOT NULL AS cancelled
           FROM platform.outbox_jobs WHERE id=$1 AND locked_by=$2`,
        [jobId, workerId],
      )
    ).rows[0];
    return row?.cancelled ?? true;
  }

  private userScope<T>(
    scope: JobScope,
    operation: (client: RawSqlClient) => Promise<T>,
  ): Promise<T> {
    return this.database.runAsTenant(
      scope.userId,
      scope.accountRole,
      scope.organizationId,
      operation,
    );
  }
}

function mapJob(row: JobRow): QueuedJob {
  return {
    id: row.id,
    queueName: row.queue_name,
    name: row.job_type,
    organizationId: row.organization_id,
    ownerUserId: row.owner_user_id,
    aggregateType: row.aggregate_type,
    aggregateId: row.aggregate_id,
    payload: row.payload,
    status: row.status,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    timeoutMs: row.timeout_ms,
    progress: row.progress,
    progressMessage: row.progress_message,
    result: row.result,
    availableAt: iso(row.available_at)!,
    startedAt: iso(row.started_at),
    finishedAt: iso(row.finished_at),
    cancelRequestedAt: iso(row.cancel_requested_at),
    deadLetteredAt: iso(row.dead_lettered_at),
    lastError: row.last_error,
    createdAt: iso(row.created_at)!,
    updatedAt: iso(row.updated_at)!,
  };
}

function publicJob(job: QueuedJob): PublicJob {
  const { payload: _payload, ...view } = job;
  return view;
}

function iso(value: Date | string | null): string | null {
  return value === null
    ? null
    : value instanceof Date
      ? value.toISOString()
      : new Date(value).toISOString();
}

function boundedInteger(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const selected = value ?? fallback;
  if (!Number.isInteger(selected) || selected < min || selected > max)
    throw new Error('invalid job option');
  return selected;
}

function integer(value: string | undefined): number {
  return Math.max(0, Math.trunc(number(value)));
}

function number(value: string | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function nullableNumber(value: string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
