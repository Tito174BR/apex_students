import type { Pool } from 'pg';

export interface QueuedJob {
  id: string;
  jobType: string;
  payload: Record<string, unknown>;
  attempts: number;
  maxAttempts: number;
}

export type JobHandler = (job: QueuedJob) => Promise<void>;

export class PostgresWorker {
  constructor(
    private readonly pool: Pool,
    private readonly workerId: string,
    private readonly handlers: ReadonlyMap<string, JobHandler> = new Map(),
  ) {}

  async runOnce(): Promise<boolean> {
    const client = await this.pool.connect();
    let job: QueuedJob | undefined;
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('app.current_role', 'SERVICE', true)",
      );
      const result = await client.query<JobRow>(
        `WITH candidate AS (
           SELECT id
           FROM platform.outbox_jobs
           WHERE attempts < max_attempts
             AND (
               (status IN ('PENDING', 'FAILED') AND available_at <= now())
               OR (status = 'PROCESSING' AND locked_at < now() - interval '5 minutes')
             )
           ORDER BY available_at, created_at
           FOR UPDATE SKIP LOCKED
           LIMIT 1
         )
         UPDATE platform.outbox_jobs j
         SET status = 'PROCESSING', locked_at = now(), locked_by = $1,
             attempts = j.attempts + 1, updated_at = now()
         FROM candidate
         WHERE j.id = candidate.id
         RETURNING j.id, j.job_type, j.payload, j.attempts, j.max_attempts`,
        [this.workerId],
      );
      const row = result.rows[0];
      if (!row) {
        await client.query('COMMIT');
        return false;
      }
      job = {
        id: row.id,
        jobType: row.job_type,
        payload: row.payload,
        attempts: row.attempts,
        maxAttempts: row.max_attempts,
      };
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      client.release();
      throw error;
    }
    client.release();

    try {
      const handler = this.handlers.get(job.jobType);
      if (!handler) throw new Error(`no handler for job type ${job.jobType}`);
      await handler(job);
      await this.finish(job.id);
    } catch (error) {
      await this.fail(
        job.id,
        error instanceof Error ? error.message : String(error),
        job.attempts >= job.maxAttempts,
      );
    }
    return true;
  }

  private async finish(jobId: string): Promise<void> {
    await this.pool.query(
      `UPDATE platform.outbox_jobs
       SET status = 'COMPLETED', locked_at = NULL, locked_by = NULL, updated_at = now()
       WHERE id = $1 AND status = 'PROCESSING' AND locked_by = $2`,
      [jobId, this.workerId],
    );
  }

  private async fail(
    jobId: string,
    message: string,
    terminal: boolean,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE platform.outbox_jobs
       SET status = CASE WHEN $2 THEN 'FAILED'::platform.job_status ELSE 'PENDING'::platform.job_status END,
           available_at = now() + (power(2, least(attempts, 8)) * interval '1 second'),
           locked_at = NULL, locked_by = NULL, last_error = $3, updated_at = now()
       WHERE id = $1 AND status = 'PROCESSING' AND locked_by = $4`,
      [jobId, terminal, message, this.workerId],
    );
  }
}

interface JobRow {
  id: string;
  job_type: string;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
}
