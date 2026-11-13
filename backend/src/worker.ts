import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { PlanUsageRepository } from './modules/plans/plan-usage.repository.js';
import { SessionRepository } from './modules/session/session.repository.js';
import { PostgresWorker } from './platform/jobs/postgres-worker.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required for the worker');

const pool = new Pool({ connectionString: databaseUrl, max: 4 });
const usage = new PlanUsageRepository(pool);
const sessions = new SessionRepository(pool);
const worker = new PostgresWorker(
  pool,
  `worker-${randomUUID()}`,
  new Map([
    [
      'AI_USAGE_SETTLE',
      async (job) => {
        const payload = job.payload;
        if (
          typeof payload.reservationId !== 'string' ||
          typeof payload.userId !== 'string' ||
          typeof payload.usage !== 'object' ||
          payload.usage === null
        ) {
          throw new Error('invalid AI_USAGE_SETTLE payload');
        }
        await usage.settleTutorUsage(
          payload.reservationId,
          payload.userId,
          payload.usage as Parameters<
            PlanUsageRepository['settleTutorUsage']
          >[2],
        );
      },
    ],
    [
      'STUDY_ACTIVITY_GENERATE',
      async (job) => {
        const payload = job.payload;
        if (
          typeof payload.studentId !== 'string' ||
          typeof payload.sessionId !== 'string'
        ) {
          throw new Error('invalid STUDY_ACTIVITY_GENERATE payload');
        }
        await sessions.generateNextActivityFromState(
          payload.studentId,
          payload.sessionId,
        );
      },
    ],
  ]),
);

async function shutdown(): Promise<void> {
  await pool.end();
  process.exit(0);
}

process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());

let lastReservationCleanup = 0;
while (true) {
  if (Date.now() - lastReservationCleanup >= 60_000) {
    await usage.releaseOrphanedReservations();
    lastReservationCleanup = Date.now();
  }
  const processed = await worker.runOnce();
  if (!processed) await new Promise((resolve) => setTimeout(resolve, 1000));
}
