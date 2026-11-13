import { describe, expect, it, vi } from 'vitest';
import { PostgresWorker } from './postgres-worker.js';

describe('PostgresWorker', () => {
  it('claims a job, runs its handler and marks it completed', async () => {
    const job = {
      id: 'job-1',
      job_type: 'STUDY_PROGRESS_RECOMPUTE',
      payload: { studentId: 'student-1' },
      attempts: 1,
      max_attempts: 5,
    };
    const client = {
      query: vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce({ rows: [job] })
        .mockResolvedValueOnce(undefined),
      release: vi.fn(),
    };
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
      query: vi.fn().mockResolvedValue(undefined),
    };
    const handler = vi.fn().mockResolvedValue(undefined);
    const worker = new PostgresWorker(
      pool as never,
      'worker-1',
      new Map([['STUDY_PROGRESS_RECOMPUTE', handler]]),
    );

    await expect(worker.runOnce()).resolves.toBe(true);
    expect(handler).toHaveBeenCalledWith({
      id: 'job-1',
      jobType: 'STUDY_PROGRESS_RECOMPUTE',
      payload: { studentId: 'student-1' },
      attempts: 1,
      maxAttempts: 5,
    });
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining("SET status = 'COMPLETED'"),
      ['job-1', 'worker-1'],
    );
    expect(client.release).toHaveBeenCalledOnce();
  });

  it('backs off a failed job and marks the terminal attempt', async () => {
    const client = {
      query: vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce({
          rows: [
            {
              id: 'job-2',
              job_type: 'UNKNOWN',
              payload: {},
              attempts: 5,
              max_attempts: 5,
            },
          ],
        })
        .mockResolvedValueOnce(undefined),
      release: vi.fn(),
    };
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
      query: vi.fn().mockResolvedValue(undefined),
    };
    const worker = new PostgresWorker(pool as never, 'worker-1');

    await expect(worker.runOnce()).resolves.toBe(true);
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining("SET status = CASE WHEN $2 THEN 'FAILED'"),
      ['job-2', true, 'no handler for job type UNKNOWN', 'worker-1'],
    );
  });
});
