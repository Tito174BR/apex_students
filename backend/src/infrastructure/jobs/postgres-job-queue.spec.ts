import { describe, expect, it, vi } from 'vitest';
import type { RawSqlClient } from '../../platform/database/rls-database-context.js';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresJobQueue } from './postgres-job-queue.js';

const row = {
  id: '00000000-0000-4000-8000-000000000010',
  queue_name: 'rag',
  job_type: 'AGENT_DOCUMENT_INDEX',
  organization_id: '00000000-0000-4000-8000-000000000002',
  owner_user_id: '00000000-0000-4000-8000-000000000001',
  aggregate_type: 'agent-document',
  aggregate_id: '00000000-0000-4000-8000-000000000020',
  payload: { private: 'server-only' },
  status: 'PENDING',
  attempts: 0,
  max_attempts: 4,
  timeout_ms: 360_000,
  progress: 0,
  progress_message: null,
  result: null,
  available_at: new Date('2026-11-03T12:00:00Z'),
  started_at: null,
  finished_at: null,
  cancel_requested_at: null,
  dead_lettered_at: null,
  last_error: null,
  created_at: new Date('2026-11-03T12:00:00Z'),
  updated_at: new Date('2026-11-03T12:00:00Z'),
} as const;

describe('PostgresJobQueue', () => {
  it('enqueues in the authenticated tenant and never exposes payload', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [row], rowCount: 1 });
    const runAsTenant = vi.fn(
      async (
        _userId: string,
        _role: string,
        _organizationId: string,
        operation: (client: RawSqlClient) => Promise<unknown>,
      ) => operation({ query } as unknown as RawSqlClient),
    );
    const queue = new PostgresJobQueue({
      runAsTenant,
    } as unknown as RlsDatabaseContext);

    const result = await queue.enqueue('AGENT_DOCUMENT_INDEX', row.payload, {
      userId: row.owner_user_id,
      accountRole: 'STUDENT',
      organizationId: row.organization_id,
      queueName: 'rag',
      aggregateType: row.aggregate_type,
      aggregateId: row.aggregate_id,
      idempotencyKey: 'same-request',
    });

    expect(runAsTenant).toHaveBeenCalledWith(
      row.owner_user_id,
      'STUDENT',
      row.organization_id,
      expect.any(Function),
    );
    expect(result).not.toHaveProperty('payload');
    expect(query.mock.calls[0]?.[0]).toContain('ON CONFLICT');
  });

  it('claims with the worker database role and SKIP LOCKED', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({
        rows: [{ ...row, status: 'PROCESSING', attempts: 1 }],
        rowCount: 1,
      });
    const runAsWorker = vi.fn(
      async (operation: (client: RawSqlClient) => Promise<unknown>) =>
        operation({ query } as unknown as RawSqlClient),
    );
    const queue = new PostgresJobQueue({
      runAsWorker,
    } as unknown as RlsDatabaseContext);

    const claimed = await queue.claim('worker:1', 'rag', 420_000);

    expect(runAsWorker).toHaveBeenCalledOnce();
    expect(query.mock.calls[2]?.[0]).toContain('FOR UPDATE SKIP LOCKED');
    expect(query.mock.calls[2]?.[0]).toContain('RETURNING j.*');
    expect(claimed).toMatchObject({ status: 'PROCESSING', attempts: 1 });
  });

  it('fail sem retry manda direto para dead-letter na 1ª tentativa', async () => {
    const query = vi
      .fn()
      .mockResolvedValue({ rows: [{ cancelled: false }], rowCount: 1 });
    const runAsWorker = vi.fn(
      async (operation: (client: RawSqlClient) => Promise<unknown>) =>
        operation({ query } as unknown as RawSqlClient),
    );
    const queue = new PostgresJobQueue({
      runAsWorker,
    } as unknown as RlsDatabaseContext);
    const job = { id: row.id, attempts: 1, maxAttempts: 4 } as never;

    expect(await queue.fail('worker-1', job, new Error('x'))).toBe('RETRY');
    expect(await queue.fail('worker-1', job, new Error('x'), false)).toBe(
      'DEAD_LETTER',
    );
    expect(query.mock.calls[3]?.[1]?.[2]).toBe('FAILED');
  });
});
