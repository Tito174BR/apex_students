import type {
  AnalyticsKind,
  DashboardScope,
} from '../../core/admin/analytics.js';
import type {
  AdminAnalyticsRepository,
  AnalyticsRaw,
} from '../../core/ports/admin-analytics-repository.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { queryDrilldown } from './admin-drilldown.js';
import { queryFacts } from './admin-facts.js';
import { queryAnalytics } from './admin-analytics-queries.js';

export class PostgresAdminAnalyticsRepository implements AdminAnalyticsRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  /** O papel ADMIN é privilegiado nas políticas de RLS; é por isso que as consultas enxergam todas as contas. */
  private run<T>(
    adminId: string,
    operation: Parameters<RlsDatabaseContext['runAsUser']>[2] extends (
      client: infer C,
    ) => Promise<unknown>
      ? (client: C) => Promise<T>
      : never,
  ): Promise<T> {
    return this.database.runAsUser(adminId, 'ADMIN', operation);
  }

  query(
    adminId: string,
    kind: AnalyticsKind,
    days: number,
  ): Promise<AnalyticsRaw> {
    return this.run(adminId, (client) =>
      queryAnalytics(
        client,
        kind as Exclude<AnalyticsKind, `perf-${string}`>,
        days,
      ),
    );
  }

  facts(adminId: string, scope: DashboardScope) {
    return this.run(adminId, (client) => queryFacts(client, scope));
  }

  drilldown(adminId: string, id: string) {
    return this.run(adminId, (client) => queryDrilldown(client, id));
  }

  ping(adminId: string): Promise<number> {
    return this.run(adminId, async (client) => {
      const begin = process.hrtime.bigint();
      await client.query('SELECT 1');
      return Math.round(Number(process.hrtime.bigint() - begin) / 1e6);
    });
  }
}
