import type { Sequelize, Transaction } from 'sequelize';
import type { AccountRole } from '../../core/ports/auth-repository.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';

const ALLOWED_ROLES = new Set<AccountRole>([
  'STUDENT',
  'EDUCATOR',
  'REVIEWER',
  'ADMIN',
  'SERVICE',
]);

export class RlsDatabaseContext {
  constructor(private readonly sequelize: Sequelize) {}

  runAsService<T>(operation: (client: RawSqlClient) => Promise<T>): Promise<T> {
    return this.run('', 'SERVICE', operation);
  }

  runAsWorker<T>(operation: (client: RawSqlClient) => Promise<T>): Promise<T> {
    return this.runWithDatabaseRole('app_worker', '', 'SERVICE', '', operation);
  }

  runAsUser<T>(
    userId: string,
    role: AccountRole,
    operation: (client: RawSqlClient) => Promise<T>,
  ): Promise<T> {
    if (!UUID_PATTERN.test(userId)) throw new Error('invalid user id');
    if (!ALLOWED_ROLES.has(role)) throw new Error('invalid account role');
    return this.run(userId, role, operation);
  }

  runAsTenant<T>(
    userId: string,
    role: AccountRole,
    organizationId: string,
    operation: (client: RawSqlClient) => Promise<T>,
  ): Promise<T> {
    if (!UUID_PATTERN.test(organizationId))
      throw new Error('invalid organization id');
    return this.run(userId, role, operation, organizationId);
  }

  private async run<T>(
    userId: string,
    role: AccountRole,
    operation: (client: RawSqlClient) => Promise<T>,
    organizationId = '',
  ): Promise<T> {
    return this.runWithDatabaseRole(
      'app_runtime',
      userId,
      role,
      organizationId,
      operation,
    );
  }

  private async runWithDatabaseRole<T>(
    databaseRole: 'app_runtime' | 'app_worker',
    userId: string,
    role: AccountRole,
    organizationId: string,
    operation: (client: RawSqlClient) => Promise<T>,
  ): Promise<T> {
    return this.sequelize.transaction(async (transaction) => {
      const client = new RawSqlClient(this.sequelize, transaction);
      await client.query(`SET LOCAL ROLE ${databaseRole}`);
      await client.query(
        "SELECT set_config('app.current_user_id', $1, true), set_config('app.current_role', $2, true), set_config('app.current_organization_id', $3, true)",
        [userId, role, organizationId],
      );
      return operation(client);
    });
  }
}

export interface RawSqlResult<T> {
  rows: T[];
  rowCount: number;
}

/**
 * Thin compatibility boundary over Sequelize raw queries. It intentionally
 * exposes no model/ORM API: every repository supplies explicit SQL and binds.
 */
export class RawSqlClient {
  constructor(
    private readonly sequelize: Sequelize,
    private readonly transaction: Transaction,
  ) {}

  async query<T = Record<string, unknown>>(
    sql: string,
    bind: readonly unknown[] = [],
  ): Promise<RawSqlResult<T>> {
    const [rawRows, metadata] = await this.sequelize.query(sql, {
      bind: [...bind],
      transaction: this.transaction,
    });
    const rows = Array.isArray(rawRows) ? (rawRows as T[]) : [];
    return {
      rows,
      rowCount: readRowCount(metadata, rows.length),
    };
  }
}

function readRowCount(metadata: unknown, fallback: number): number {
  if (
    typeof metadata === 'object' &&
    metadata !== null &&
    'rowCount' in metadata &&
    typeof metadata.rowCount === 'number'
  ) {
    return metadata.rowCount;
  }
  return fallback;
}
