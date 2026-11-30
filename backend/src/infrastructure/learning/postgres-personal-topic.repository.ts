import {
  PersonalRuleError,
  type MaterialSource,
  type ResearchState,
} from '../../core/content/personal-topic.js';
import type { AccountRole } from '../../core/ports/auth-repository.js';
import type {
  PersonalTopicDetail,
  PersonalTopicRecord,
  PersonalTopicRepository,
  PersonalUsage,
} from '../../core/ports/personal-topic-repository.js';
import type {
  TopicProgress,
  TopicStatus,
} from '../../core/study/topic-progress.js';
import type {
  RawSqlClient,
  RlsDatabaseContext,
} from '../../platform/database/rls-database-context.js';

interface Row {
  id: string;
  import_id: string | null;
  title: string;
  position: number;
  research: ResearchState;
  researched_at: Date | null;
  sources: MaterialSource[];
  prerequisite_ids: string[];
  has_material: boolean;
  status: TopicStatus;
  mastery: string;
  sessions: number;
  review_stage: number;
  last_studied_at: Date | null;
  next_review_at: Date | null;
  created_at: Date;
  material?: string | null;
}

const CURRENT_MONTH = `(date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo'))::date`;

const COLUMNS = `id, import_id, title, position, research, researched_at, sources,
                 prerequisite_ids, material IS NOT NULL AS has_material, status, mastery,
                 sessions, review_stage, last_studied_at, next_review_at, created_at`;

function record(row: Row): PersonalTopicRecord {
  return {
    id: row.id,
    importId: row.import_id,
    title: row.title,
    position: row.position,
    research: row.research,
    researchedAt: row.researched_at?.toISOString() ?? null,
    sources: row.sources,
    prerequisiteIds: row.prerequisite_ids,
    hasMaterial: row.has_material,
    progress: {
      topicId: row.id,
      status: row.status,
      mastery: Number(row.mastery),
      sessions: row.sessions,
      reviewStage: row.review_stage,
      lastStudiedAt: row.last_studied_at?.toISOString() ?? null,
      nextReviewAt: row.next_review_at?.toISOString() ?? null,
    },
    createdAt: row.created_at.toISOString(),
  };
}

export class PostgresPersonalTopicRepository implements PersonalTopicRepository {
  /** `monthlyBudget`: pesquisas por mês de todas as contas juntas (`null` = sem teto). */
  constructor(
    private readonly database: RlsDatabaseContext,
    private readonly monthlyBudget: number | null = null,
  ) {}

  async researchBudgetLeft(
    userId: string,
    role: AccountRole,
  ): Promise<number | null> {
    if (this.monthlyBudget === null) return null;
    const budget = this.monthlyBudget;
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<{ used: number }>(
        `SELECT used FROM learning.research_budget WHERE month = ${CURRENT_MONTH}`,
      );
      return Math.max(0, budget - (result.rows[0]?.used ?? 0));
    });
  }

  /**
   * Reserva `count` pesquisas no teto global, na transação de quem cria os assuntos. O UPSERT só
   * soma se couber: com a linha travada, o pedido concorrente reavalia e recusa.
   */
  private async claimBudget(
    client: RawSqlClient,
    count: number,
  ): Promise<void> {
    const limit = this.monthlyBudget!;
    const claimed =
      count <= limit
        ? await client.query(
            `INSERT INTO learning.research_budget (month, used)
             VALUES (${CURRENT_MONTH}, $1)
             ON CONFLICT (month) DO UPDATE
               SET used = learning.research_budget.used + EXCLUDED.used
               WHERE learning.research_budget.used + EXCLUDED.used <= $2
             RETURNING used`,
            [count, limit],
          )
        : { rows: [] };
    if (claimed.rows.length === 0) {
      throw new PersonalRuleError(
        'RESEARCH_UNAVAILABLE',
        'A pesquisa na web atingiu o limite deste mês para todos os usuários. Adicione sem pesquisar; ela volta no próximo mês.',
      );
    }
  }

  usage(userId: string, role: AccountRole): Promise<PersonalUsage> {
    return this.database.runAsUser(userId, role, async (client) => {
      const { existing, researchThisMonth, contentImportIds } =
        await this.usageOf(client, userId);
      return { existing, researchThisMonth, contentImportIds };
    });
  }

  private async usageOf(client: RawSqlClient, userId: string) {
    const result = await client.query<{
      existing: string;
      research_this_month: string;
      next_position: number;
      content_import_ids: string[];
    }>(
      `SELECT (SELECT count(*) FROM learning.personal_topics WHERE user_id = $1) AS existing,
              (SELECT count(*) FROM learning.research_usage
                WHERE user_id = $1 AND refunded_at IS NULL
                  AND created_at >= (date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')
                                     AT TIME ZONE 'America/Sao_Paulo')) AS research_this_month,
              (SELECT COALESCE(max(position) + 1, 0) FROM learning.personal_topics
                WHERE user_id = $1) AS next_position,
              (SELECT COALESCE(array_agg(DISTINCT import_id), '{}') FROM learning.personal_topics
                WHERE user_id = $1 AND import_id IS NOT NULL) AS content_import_ids`,
      [userId],
    );
    const row = result.rows[0]!;
    return {
      existing: Number(row.existing),
      researchThisMonth: Number(row.research_this_month),
      nextPosition: Number(row.next_position),
      contentImportIds: row.content_import_ids,
    };
  }

  list(userId: string, role: AccountRole): Promise<PersonalTopicRecord[]> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<Row>(
        `SELECT ${COLUMNS} FROM learning.personal_topics
          WHERE user_id = $1 ORDER BY position, created_at, title`,
        [userId],
      );
      return result.rows.map(record);
    });
  }

  get(
    userId: string,
    role: AccountRole,
    id: string,
  ): Promise<PersonalTopicDetail | null> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<Row>(
        `SELECT ${COLUMNS}, material FROM learning.personal_topics
          WHERE id = $1 AND user_id = $2`,
        [id, userId],
      );
      const row = result.rows[0];
      return row ? { ...record(row), material: row.material ?? null } : null;
    });
  }

  create(
    userId: string,
    role: AccountRole,
    input: {
      importId: string | null;
      titles: readonly string[];
      research: boolean;
    },
    check: (usage: PersonalUsage, adding: number) => void,
  ): Promise<{ id: string; title: string }[]> {
    return this.database.runAsUser(userId, role, async (client) => {
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtext('personal_topics:' || $1))",
        [userId],
      );
      const row = await this.usageOf(client, userId);
      check(
        {
          existing: row.existing,
          researchThisMonth: row.researchThisMonth,
          contentImportIds: row.contentImportIds,
        },
        input.titles.length,
      );
      if (input.research && this.monthlyBudget !== null) {
        await this.claimBudget(client, input.titles.length);
      }
      const created: { id: string; title: string }[] = [];
      let position = row.nextPosition;
      for (const title of input.titles) {
        const inserted = await client.query<{ id: string; title: string }>(
          `INSERT INTO learning.personal_topics
             (user_id, import_id, title, position, research, researched_at)
           VALUES ($1, $2, $3, $4, $5, CASE WHEN $5 = 'PENDING' THEN now() END)
           ON CONFLICT (user_id, title) DO NOTHING
           RETURNING id, title`,
          [
            userId,
            input.importId,
            title,
            position,
            input.research ? 'PENDING' : 'NONE',
          ],
        );
        if (inserted.rows[0]) {
          created.push(inserted.rows[0]);
          position += 1;
          if (input.research) {
            await client.query(
              'INSERT INTO learning.research_usage (user_id) VALUES ($1)',
              [userId],
            );
          }
        }
      }
      return created;
    });
  }

  contents(userId: string, role: AccountRole) {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<{
        id: string;
        personal_name: string | null;
      }>(
        `SELECT id, personal_name FROM learning.content_imports
          WHERE user_id = $1
            AND id IN (SELECT import_id FROM learning.personal_topics WHERE user_id = $1)`,
        [userId],
      );
      return result.rows.map((row) => ({
        importId: row.id,
        name: row.personal_name,
      }));
    });
  }

  renameContent(
    userId: string,
    role: AccountRole,
    importId: string,
    name: string,
  ): Promise<boolean> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query(
        `UPDATE learning.content_imports SET personal_name = $3
          WHERE id = $1 AND user_id = $2
            AND id IN (SELECT import_id FROM learning.personal_topics WHERE user_id = $2)
          RETURNING id`,
        [importId, userId, name],
      );
      return result.rows.length > 0;
    });
  }

  /**
   * Devolve ao mês uma pesquisa que falhou: marca a linha mais recente do mês e solta o teto global.
   * `maxRefunds` limita as devoluções do mês (`null` = sem teto): falha que já custou crédito ao
   * provedor, repetida, não pode sair de graça para sempre.
   */
  async refundResearch(
    userId: string,
    role: AccountRole,
    maxRefunds: number | null,
  ): Promise<void> {
    await this.database.runAsUser(userId, role, async (client) => {
      const monthStart = `(date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')`;
      const refunded = await client.query(
        `UPDATE learning.research_usage SET refunded_at = now()
          WHERE id = (SELECT id FROM learning.research_usage
                       WHERE user_id = $1 AND refunded_at IS NULL
                         AND created_at >= ${monthStart}
                       ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE SKIP LOCKED)
            AND ($2::int IS NULL OR
                 (SELECT count(*) FROM learning.research_usage
                   WHERE user_id = $1 AND refunded_at >= ${monthStart}) < $2::int)
          RETURNING id`,
        [userId, maxRefunds],
      );
      if (refunded.rows.length > 0 && this.monthlyBudget !== null) {
        await client.query(
          `UPDATE learning.research_budget SET used = GREATEST(used - 1, 0)
            WHERE month = ${CURRENT_MONTH}`,
        );
      }
    });
  }

  async retryResearch(
    userId: string,
    role: AccountRole,
    id: string,
    check: (
      usage: PersonalUsage,
      topic: { research: ResearchState; researchedAt: string | null },
    ) => void,
  ): Promise<{ id: string; title: string } | null> {
    return this.database.runAsUser(userId, role, async (client) => {
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtext('personal_topics:' || $1))",
        [userId],
      );
      const found = await client.query<{
        id: string;
        title: string;
        research: ResearchState;
        researched_at: Date | null;
      }>(
        `SELECT id, title, research, researched_at FROM learning.personal_topics
          WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [id, userId],
      );
      const topic = found.rows[0];
      if (!topic) return null;
      const usage = await this.usageOf(client, userId);
      check(
        {
          existing: usage.existing,
          researchThisMonth: usage.researchThisMonth,
          contentImportIds: usage.contentImportIds,
        },
        {
          research: topic.research,
          researchedAt: topic.researched_at?.toISOString() ?? null,
        },
      );
      if (this.monthlyBudget !== null) await this.claimBudget(client, 1);
      await client.query(
        'INSERT INTO learning.research_usage (user_id) VALUES ($1)',
        [userId],
      );
      await client.query(
        `UPDATE learning.personal_topics
            SET research = 'PENDING', researched_at = now()
          WHERE id = $1 AND user_id = $2`,
        [id, userId],
      );
      return { id: topic.id, title: topic.title };
    });
  }

  async saveResearch(
    userId: string,
    role: AccountRole,
    id: string,
    result: {
      research: ResearchState;
      material?: string;
      sources?: readonly MaterialSource[];
    },
  ): Promise<void> {
    await this.database.runAsUser(userId, role, (client) =>
      client.query(
        `UPDATE learning.personal_topics
            SET research = $3, material = $4, sources = $5::jsonb
          WHERE id = $1 AND user_id = $2`,
        [
          id,
          userId,
          result.research,
          result.material ?? null,
          JSON.stringify(result.sources ?? []),
        ],
      ),
    );
  }

  async savePrerequisites(
    userId: string,
    role: AccountRole,
    prerequisites: ReadonlyMap<string, readonly string[]>,
  ): Promise<void> {
    if (prerequisites.size === 0) return;
    await this.database.runAsUser(userId, role, async (client) => {
      for (const [id, ids] of prerequisites) {
        // Só vale apontar para assuntos da própria conta.
        await client.query(
          `UPDATE learning.personal_topics t
              SET prerequisite_ids = COALESCE((
                    SELECT array_agg(p.id) FROM learning.personal_topics p
                     WHERE p.user_id = $2 AND p.id = ANY($3::uuid[]) AND p.id <> t.id
                  ), '{}')
            WHERE t.id = $1 AND t.user_id = $2`,
          [id, userId, [...ids]],
        );
      }
    });
  }

  updateProgress(
    userId: string,
    role: AccountRole,
    id: string,
    next: (current: TopicProgress) => TopicProgress,
    sessionKey?: string,
  ): Promise<TopicProgress | null> {
    return this.database.runAsUser(userId, role, async (client) => {
      // FOR UPDATE: duas sessões ao mesmo tempo esperam uma pela outra, nenhuma se perde.
      const current = await client.query<
        Row & { last_session_key: string | null }
      >(
        `SELECT ${COLUMNS}, last_session_key FROM learning.personal_topics
          WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [id, userId],
      );
      const row = current.rows[0];
      if (!row) return null;
      if (sessionKey && row.last_session_key === sessionKey)
        return record(row).progress;
      const progress = next(record(row).progress);
      await client.query(
        `UPDATE learning.personal_topics
            SET status = $3, mastery = $4, sessions = $5, review_stage = $6,
                last_studied_at = $7, next_review_at = $8,
                last_session_key = COALESCE($9, last_session_key)
          WHERE id = $1 AND user_id = $2`,
        [
          id,
          userId,
          progress.status,
          progress.mastery,
          progress.sessions,
          progress.reviewStage,
          progress.lastStudiedAt,
          progress.nextReviewAt,
          sessionKey ?? null,
        ],
      );
      return progress;
    });
  }

  remove(userId: string, role: AccountRole, id: string): Promise<boolean> {
    return this.database.runAsUser(userId, role, async (client) => {
      const removed = await client.query(
        'DELETE FROM learning.personal_topics WHERE id = $1 AND user_id = $2',
        [id, userId],
      );
      if (removed.rowCount === 0) return false;
      await client.query(
        `UPDATE learning.personal_topics
            SET prerequisite_ids = array_remove(prerequisite_ids, $1::uuid)
          WHERE user_id = $2 AND $1::uuid = ANY(prerequisite_ids)`,
        [id, userId],
      );
      return true;
    });
  }
}
