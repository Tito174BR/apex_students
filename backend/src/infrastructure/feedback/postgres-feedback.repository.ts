import type { AccountRole } from '../../core/ports/auth-repository.js';
import type { FeedbackRepository } from '../../core/ports/feedback-repository.js';
import type { ValidFeedback } from '../../core/feedback/feedback.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

export class PostgresFeedbackRepository implements FeedbackRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  create(
    userId: string,
    role: AccountRole,
    feedback: ValidFeedback,
    userAgent: string | null,
    screenshot?: { key: string; contentType: string },
  ) {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<{
        id: string;
        created_at: Date | string;
      }>(
        `INSERT INTO platform.feedback
           (user_id, category, message, page, user_agent, screenshot_key, screenshot_type)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, created_at`,
        [
          userId,
          feedback.category,
          feedback.message,
          feedback.page,
          userAgent?.slice(0, 300) ?? null,
          screenshot?.key ?? null,
          screenshot?.contentType ?? null,
        ],
      );
      const row = result.rows[0]!;
      return { id: row.id, createdAt: new Date(row.created_at).toISOString() };
    });
  }
}
