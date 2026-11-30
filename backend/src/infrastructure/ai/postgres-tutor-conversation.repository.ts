import type { AccountRole } from '../../core/ports/auth-repository.js';
import type {
  TutorConversationMessage,
  TutorConversationRepository,
  TutorConversationSummary,
} from '../../core/ports/tutor-conversation-repository.js';
import type { ConversationSummary } from '../../core/tutor/conversation-compaction.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

interface ConversationRow {
  id: string;
  title: string | null;
  context: TutorConversationSummary['context'];
  archived_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export class PostgresTutorConversationRepository implements TutorConversationRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  list(userId: string, role: AccountRole, organizationId: string) {
    return this.database.runAsTenant(
      userId,
      role,
      organizationId,
      async (client) => {
        const result = await client.query<ConversationRow>(
          `SELECT id, title, context, archived_at, created_at, updated_at
           FROM ai.conversations
          WHERE student_id = $1 AND organization_id = $2
          ORDER BY updated_at DESC
          LIMIT 100`,
          [userId, organizationId],
        );
        return result.rows.map(mapConversation);
      },
    );
  }

  create(
    userId: string,
    role: AccountRole,
    organizationId: string,
    input: { title: string; context?: TutorConversationSummary['context'] },
  ) {
    return this.database.runAsTenant(
      userId,
      role,
      organizationId,
      async (client) => {
        const result = await client.query<ConversationRow>(
          `INSERT INTO ai.conversations (student_id, organization_id, title, context)
         VALUES ($1, $2, $3, $4::jsonb)
         RETURNING id, title, context, archived_at, created_at, updated_at`,
          [
            userId,
            organizationId,
            input.title,
            input.context == null ? null : JSON.stringify(input.context),
          ],
        );
        const row = result.rows[0];
        if (!row) throw new Error('failed to create conversation');
        return mapConversation(row);
      },
    );
  }

  history(
    userId: string,
    role: AccountRole,
    organizationId: string,
    conversationId: string,
  ): Promise<TutorConversationMessage[] | null> {
    return this.database.runAsTenant(
      userId,
      role,
      organizationId,
      async (client) => {
        const owned = await client.query(
          `SELECT 1 FROM ai.conversations WHERE id = $1 AND student_id = $2 AND organization_id = $3`,
          [conversationId, userId, organizationId],
        );
        if (owned.rowCount === 0) return null;
        const result = await client.query<{
          id: string;
          role: string;
          content: string;
          created_at: Date | string;
        }>(
          `SELECT id, role, content, created_at FROM ai.messages
          WHERE conversation_id = $1 AND role IN ('USER', 'ASSISTANT')
          ORDER BY message_order`,
          [conversationId],
        );
        return result.rows.map((row) => ({
          id: row.id,
          role: row.role === 'USER' ? 'user' : 'assistant',
          content: row.content,
          createdAt: iso(row.created_at),
        }));
      },
    );
  }

  saveExchange(
    userId: string,
    role: AccountRole,
    organizationId: string,
    conversationId: string,
    input: {
      user: string;
      assistant: string;
      model?: string;
      finishReason?: string;
    },
  ): Promise<{
    user: TutorConversationMessage;
    assistant: TutorConversationMessage;
  }> {
    return this.database.runAsTenant(
      userId,
      role,
      organizationId,
      async (client) => {
        const updated = await client.query(
          `UPDATE ai.conversations
            SET updated_at = now(), archived_at = NULL
          WHERE id = $1 AND student_id = $2 AND organization_id = $3`,
          [conversationId, userId, organizationId],
        );
        if (updated.rowCount === 0) throw new Error('conversation not found');
        const inserted = await client.query<{
          id: string;
          role: string;
          content: string;
          created_at: Date | string;
        }>(
          `INSERT INTO ai.messages
           (conversation_id, role, content, model, finish_reason)
         VALUES ($1, 'USER', $2, NULL, NULL),
                ($1, 'ASSISTANT', $3, $4, $5)
         RETURNING id, role, content, created_at`,
          [
            conversationId,
            input.user,
            input.assistant,
            input.model ?? null,
            input.finishReason ?? null,
          ],
        );
        const messages = inserted.rows.map((row) => ({
          id: row.id,
          role: (row.role === 'USER' ? 'user' : 'assistant') as
            'user' | 'assistant',
          content: row.content,
          createdAt: iso(row.created_at),
        }));
        const user = messages.find((message) => message.role === 'user');
        const assistant = messages.find(
          (message) => message.role === 'assistant',
        );
        if (!user || !assistant)
          throw new Error('failed to save tutor exchange');
        return { user, assistant };
      },
    );
  }

  summary(
    userId: string,
    role: AccountRole,
    organizationId: string,
    conversationId: string,
  ): Promise<ConversationSummary | null> {
    return this.database.runAsTenant(
      userId,
      role,
      organizationId,
      async (client) => {
        const result = await client.query<{
          summary: string;
          summary_covers: number;
        }>(
          `SELECT summary, summary_covers FROM ai.conversations
            WHERE id = $1 AND student_id = $2 AND organization_id = $3
              AND summary IS NOT NULL`,
          [conversationId, userId, organizationId],
        );
        const row = result.rows[0];
        return row
          ? { content: row.summary, covers: row.summary_covers }
          : null;
      },
    );
  }

  saveSummary(
    userId: string,
    role: AccountRole,
    organizationId: string,
    conversationId: string,
    summary: ConversationSummary,
    previousCovers: number,
  ): Promise<boolean> {
    return this.change(
      userId,
      role,
      organizationId,
      `UPDATE ai.conversations SET summary = $3, summary_covers = $4
        WHERE id = $1 AND student_id = $2 AND organization_id = $5
          AND summary_covers = $6`,
      [
        conversationId,
        userId,
        summary.content,
        summary.covers,
        organizationId,
        previousCovers,
      ],
    );
  }

  rename(
    userId: string,
    role: AccountRole,
    organizationId: string,
    conversationId: string,
    title: string,
  ): Promise<boolean> {
    return this.change(
      userId,
      role,
      organizationId,
      `UPDATE ai.conversations SET title = $3
        WHERE id = $1 AND student_id = $2`,
      [conversationId, userId, title],
    );
  }

  archive(
    userId: string,
    role: AccountRole,
    organizationId: string,
    conversationId: string,
    archived: boolean,
  ): Promise<boolean> {
    return this.change(
      userId,
      role,
      organizationId,
      `UPDATE ai.conversations SET archived_at = CASE WHEN $3 THEN now() ELSE NULL END
        WHERE id = $1 AND student_id = $2`,
      [conversationId, userId, archived],
    );
  }

  remove(
    userId: string,
    role: AccountRole,
    organizationId: string,
    conversationId: string,
  ): Promise<boolean> {
    return this.change(
      userId,
      role,
      organizationId,
      `DELETE FROM ai.conversations WHERE id = $1 AND student_id = $2`,
      [conversationId, userId],
    );
  }

  private change(
    userId: string,
    role: AccountRole,
    organizationId: string,
    sql: string,
    values: unknown[],
  ): Promise<boolean> {
    return this.database.runAsTenant(
      userId,
      role,
      organizationId,
      async (client) => {
        const result = await client.query(sql, values);
        return (result.rowCount ?? 0) > 0;
      },
    );
  }
}

function mapConversation(row: ConversationRow): TutorConversationSummary {
  return {
    id: row.id,
    title: row.title ?? 'Nova conversa',
    context: row.context,
    archived: row.archived_at !== null,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function iso(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}
