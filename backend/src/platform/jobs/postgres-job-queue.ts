import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import {
  JOB_QUEUE,
  type JobOptions,
  type JobQueue,
} from '../../core/ports/job-queue.js';

export { JOB_QUEUE };

export class PostgresJobQueue implements JobQueue {
  constructor(private readonly pool: Pool | null) {}

  async enqueue<T>(
    name: string,
    payload: T,
    options: JobOptions = {},
  ): Promise<{ jobId: string }> {
    if (!this.pool) throw new Error('database is not configured');
    const idempotencyKey = options.idempotencyKey ?? null;
    const aggregateId = idempotencyKey ?? randomUUID();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('app.current_role', 'SERVICE', true)",
      );
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO platform.outbox_jobs
          (job_type, aggregate_type, aggregate_id, payload, idempotency_key, available_at)
         VALUES ($1, 'JOB', $2, $3::jsonb, $4,
                 now() + ($5::integer * interval '1 millisecond'))
         ON CONFLICT (job_type, idempotency_key)
           WHERE idempotency_key IS NOT NULL
         DO NOTHING
         RETURNING id`,
        [
          name,
          aggregateId,
          JSON.stringify(payload),
          idempotencyKey,
          options.delayMs ?? 0,
        ],
      );
      const jobId =
        inserted.rows[0]?.id ||
        (
          await client.query<{ id: string }>(
            `SELECT id FROM platform.outbox_jobs
             WHERE job_type = $1 AND idempotency_key = $2`,
            [name, idempotencyKey],
          )
        ).rows[0]?.id;
      if (!jobId) throw new Error('job was not created');
      await client.query('COMMIT');
      return { jobId };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

export function createPostgresJobQueue(
  pool: ConstructorParameters<typeof PostgresJobQueue>[0],
): PostgresJobQueue {
  return new PostgresJobQueue(pool);
}
