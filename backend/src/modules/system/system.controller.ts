import { Controller, Get, Inject } from '@nestjs/common';
import type { Pool } from 'pg';
import { DATABASE_POOL } from '../../platform/database/database.module.js';

@Controller()
export class SystemController {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool | null) {}

  @Get('health')
  async health() {
    if (!this.pool) {
      return {
        status: 'degraded',
        service: 'app-estudantes-api',
        apiVersion: 'v1',
        database: 'unconfigured',
      };
    }
    try {
      const result = await this.pool.query<{ pending: string }>(
        `SELECT count(*) FILTER (WHERE status IN ('PENDING', 'PROCESSING', 'FAILED'))::text AS pending
         FROM platform.outbox_jobs`,
      );
      return {
        status: 'ok',
        service: 'app-estudantes-api',
        apiVersion: 'v1',
        database: 'ok',
        outboxPending: Number(result.rows[0]?.pending || 0),
      };
    } catch {
      return {
        status: 'degraded',
        service: 'app-estudantes-api',
        apiVersion: 'v1',
        database: 'unavailable',
      };
    }
  }

  @Get('metrics')
  async metrics() {
    if (!this.pool) return { database: 'unconfigured', outbox: {} };
    try {
      const result = await this.pool.query<{
        status: string;
        count: string;
        oldest_seconds: string | null;
      }>(
        `SELECT status::text, count(*)::text,
                EXTRACT(EPOCH FROM (now() - min(created_at)))::text AS oldest_seconds
         FROM platform.outbox_jobs
         GROUP BY status`,
      );
      return {
        database: 'ok',
        outbox: Object.fromEntries(
          result.rows.map((row) => [
            row.status,
            {
              count: Number(row.count),
              oldestSeconds: row.oldest_seconds
                ? Number(row.oldest_seconds)
                : 0,
            },
          ]),
        ),
      };
    } catch {
      return { database: 'unavailable', outbox: {} };
    }
  }

  @Get('system/context')
  context() {
    return {
      product: 'Kairya',
      architecture: 'modular-monolith',
      apiVersion: 'v1',
      capabilities: [
        'exam-subject-validation',
        'study-next-activity',
        'session-transition',
        'ai-tutor-chat',
      ],
    };
  }
}
