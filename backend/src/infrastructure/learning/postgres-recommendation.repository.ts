import type {
  RecommendationKind,
  RecommendationStatus,
} from '../../core/content/recommendations.js';
import type { AccountRole } from '../../core/ports/auth-repository.js';
import type {
  Recommendation,
  RecommendationForReview,
  RecommendationRepository,
} from '../../core/ports/recommendation-repository.js';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

const CURRENT_MONTH = `(date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo'))::date`;
const COLUMNS = `r.id, r.topic_id, r.kind, r.url, r.title, r.status, r.found_at`;

interface Row {
  id: string;
  topic_id: string;
  kind: RecommendationKind;
  url: string;
  title: string;
  status: RecommendationStatus;
  found_at: Date | string;
}

function view(row: Row): Recommendation {
  return {
    id: row.id,
    topicId: row.topic_id,
    kind: row.kind,
    url: row.url,
    title: row.title,
    status: row.status,
    foundAt: new Date(row.found_at).toISOString(),
  };
}

class NoBudget extends Error {}

export class PostgresRecommendationRepository implements RecommendationRepository {
  /** `monthlyBudget`: o mesmo teto global de pesquisas dos assuntos pessoais (`null` = sem teto). */
  constructor(
    private readonly database: RlsDatabaseContext,
    private readonly monthlyBudget: number | null = null,
  ) {}

  approved(
    userId: string,
    role: AccountRole,
    topicId: string,
  ): Promise<Recommendation[]> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<Row>(
        `SELECT ${COLUMNS} FROM learning.topic_recommendations r
          WHERE r.topic_id = $1 AND r.status = 'APPROVED'
          ORDER BY r.reviewed_at DESC NULLS LAST, r.found_at DESC LIMIT 12`,
        [topicId],
      );
      return result.rows.map(view);
    });
  }

  async claimSearch(
    topicId: string,
    searches: number,
    refreshDays: number,
  ): Promise<boolean> {
    try {
      return await this.database.runAsService(async (client) => {
        // Marca e confere a janela num passo só: duas abas no mesmo assunto não pesquisam duas vezes.
        const marked = await client.query(
          `INSERT INTO learning.topic_recommendation_searches AS s (topic_id, searched_at)
           VALUES ($1, now())
           ON CONFLICT (topic_id) DO UPDATE SET searched_at = now()
           WHERE s.searched_at <= now() - make_interval(days => $2)
           RETURNING s.topic_id`,
          [topicId, refreshDays],
        );
        if (marked.rows.length === 0) return false;
        if (this.monthlyBudget !== null) {
          // O INSERT da 1ª busca do mês não passa pelo WHERE do conflito: confere o teto antes.
          if (searches > this.monthlyBudget) throw new NoBudget();
          const claimed = await client.query(
            `INSERT INTO learning.research_budget (month, used)
             VALUES (${CURRENT_MONTH}, $1)
             ON CONFLICT (month) DO UPDATE
               SET used = learning.research_budget.used + EXCLUDED.used
               WHERE learning.research_budget.used + EXCLUDED.used <= $2
             RETURNING used`,
            [searches, this.monthlyBudget],
          );
          // Sem teto: desfaz a marca junto (rollback) para tentar no mês que vem.
          if (claimed.rows.length === 0) throw new NoBudget();
        }
        return true;
      });
    } catch (error) {
      if (error instanceof NoBudget) return false;
      throw error;
    }
  }

  addPending(
    topicId: string,
    items: readonly { kind: RecommendationKind; url: string; title: string }[],
  ): Promise<number> {
    if (items.length === 0) return Promise.resolve(0);
    return this.database.runAsService(async (client) => {
      const result = await client.query(
        `INSERT INTO learning.topic_recommendations (topic_id, kind, url, title)
         SELECT $1, i.kind, i.url, i.title
           FROM jsonb_to_recordset($2::jsonb) AS i(kind text, url text, title text)
         ON CONFLICT (topic_id, url) DO NOTHING
         RETURNING id`,
        [topicId, JSON.stringify(items)],
      );
      return result.rows.length;
    });
  }

  forReview(
    adminId: string,
    status: RecommendationStatus,
    limit: number,
  ): Promise<RecommendationForReview[]> {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const result = await client.query<
        Row & { topic: string; discipline: string }
      >(
        `SELECT ${COLUMNS}, t.name AS topic, s.name AS discipline
           FROM learning.topic_recommendations r
           JOIN catalog.topics t ON t.id = r.topic_id
           JOIN catalog.subjects s ON s.id = t.subject_id
          WHERE r.status = $1
          ORDER BY r.found_at DESC LIMIT $2`,
        [status, limit],
      );
      return result.rows.map((row) => ({
        ...view(row),
        topic: row.topic,
        discipline: row.discipline,
      }));
    });
  }

  review(
    adminId: string,
    id: string,
    status: Exclude<RecommendationStatus, 'PENDING'>,
    reason: string,
  ): Promise<Recommendation | null> {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const result = await client.query<Row>(
        `UPDATE learning.topic_recommendations r
            SET status = $2, reviewed_by = $3, reviewed_at = now()
          WHERE r.id = $1
          RETURNING ${COLUMNS}`,
        [id, status, adminId],
      );
      const row = result.rows[0];
      if (!row) return null;
      await client.query(
        `INSERT INTO platform.admin_actions (admin_id, action, target_type, target_id, reason)
         VALUES ($1, $2, 'RECOMMENDATION', $3, $4)`,
        [
          adminId,
          status === 'APPROVED'
            ? 'APPROVE_RECOMMENDATION'
            : 'REJECT_RECOMMENDATION',
          id,
          reason,
        ],
      );
      return view(row);
    });
  }
}
