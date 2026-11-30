import type { AccountRole } from '../../core/ports/auth-repository.js';
import type { StudyTimeRepository } from '../../core/ports/study-time-repository.js';
import type { StudyTimeState } from '../../core/study/study-time.js';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

interface Row {
  used_seconds: number;
  last_activity_at: Date | null;
}

const state = (row: Row): StudyTimeState => ({
  usedSeconds: row.used_seconds,
  lastActivityAt: row.last_activity_at?.toISOString() ?? null,
});

export class PostgresStudyTimeRepository implements StudyTimeRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  get(userId: string, role: AccountRole): Promise<StudyTimeState | null> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<Row>(
        `SELECT used_seconds, last_activity_at FROM learning.study_time WHERE user_id = $1`,
        [userId],
      );
      const row = result.rows[0];
      return row ? state(row) : null;
    });
  }

  update(
    userId: string,
    role: AccountRole,
    next: (current: StudyTimeState | null) => StudyTimeState,
  ): Promise<StudyTimeState> {
    return this.database.runAsUser(userId, role, async (client) => {
      await client.query(
        `INSERT INTO learning.study_time (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
        [userId],
      );
      const current = await client.query<Row>(
        `SELECT used_seconds, last_activity_at FROM learning.study_time
          WHERE user_id = $1 FOR UPDATE`,
        [userId],
      );
      const row = current.rows[0]!;
      const updated = next(row.last_activity_at ? state(row) : null);
      await client.query(
        `UPDATE learning.study_time SET used_seconds = $2, last_activity_at = $3 WHERE user_id = $1`,
        [userId, updated.usedSeconds, updated.lastActivityAt],
      );
      return updated;
    });
  }
}
