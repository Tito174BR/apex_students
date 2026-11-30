import {
  IMPORT_STALE_MS,
  type ImportKind,
  type ImportMatch,
  type ImportStatus,
} from '../../core/content/content-import.js';
import type { AccountRole } from '../../core/ports/auth-repository.js';
import type {
  ContentImportPatch,
  ContentImportRecord,
  ContentImportRepository,
  ContentImportUsage,
  ImportForReview,
  ImportGap,
  ImportReviewStatus,
  ImportSuggestion,
} from '../../core/ports/content-import-repository.js';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

interface ImportRow {
  id: string;
  kind: ImportKind;
  status: ImportStatus;
  failure_reason: string | null;
  headings: string[];
  matched: ImportMatch[];
  unmatched: string[];
  added_topics: number;
  added_topic_ids: string[];
  applied_objective_id: string | null;
  agent_document_id: string | null;
  agent_organization_id: string | null;
  analysis_notice: 'AI_UNAVAILABLE' | 'AI_QUOTA' | null;
  suggested_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

const COLUMNS = `id, kind, status, failure_reason, headings, matched, unmatched,
                 added_topics, added_topic_ids, applied_objective_id, agent_document_id,
                 agent_organization_id, analysis_notice,
                 suggested_at, created_at, updated_at`;

function record(row: ImportRow): ContentImportRecord {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    failureReason: row.failure_reason,
    headings: row.headings,
    matched: row.matched,
    unmatched: row.unmatched,
    addedTopics: row.added_topics,
    addedTopicIds: row.added_topic_ids,
    appliedObjectiveId: row.applied_objective_id,
    agentDocumentId: row.agent_document_id,
    agentOrganizationId: row.agent_organization_id,
    analysisNotice: row.analysis_notice,
    suggestedAt: row.suggested_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export class PostgresContentImportRepository implements ContentImportRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  create(
    userId: string,
    role: AccountRole,
    kind: ImportKind,
    check: (usage: ContentImportUsage) => void,
    source?: { documentId: string; organizationId: string },
  ): Promise<string> {
    return this.database.runAsUser(userId, role, async (client) => {
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtext('content_import:' || $1))",
        [userId],
      );
      const usage = await client.query<{
        in_progress: string;
        started_today: string;
      }>(
        `SELECT count(*) FILTER (
                  WHERE status IN ('RECEBIDA', 'LIDA')
                    AND updated_at > now() - make_interval(secs => $2)
                ) AS in_progress,
                count(*) FILTER (
                  WHERE created_at >= (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo')
                                       AT TIME ZONE 'America/Sao_Paulo')
                ) AS started_today
           FROM learning.content_imports
          WHERE user_id = $1`,
        [userId, IMPORT_STALE_MS / 1000],
      );
      check({
        inProgress: Number(usage.rows[0]?.in_progress ?? 0),
        startedToday: Number(usage.rows[0]?.started_today ?? 0),
      });
      const created = await client.query<{ id: string }>(
        `INSERT INTO learning.content_imports
           (user_id, kind, agent_document_id, agent_organization_id)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [
          userId,
          kind,
          source?.documentId ?? null,
          source?.organizationId ?? null,
        ],
      );
      return created.rows[0]!.id;
    });
  }

  async update(
    userId: string,
    role: AccountRole,
    id: string,
    patch: ContentImportPatch,
  ): Promise<void> {
    await this.database.runAsUser(userId, role, (client) =>
      client.query(
        `UPDATE learning.content_imports
            SET status = $3,
                failure_reason = COALESCE($4, failure_reason),
                headings = COALESCE($5::text[], headings),
                matched = COALESCE($6::jsonb, matched),
                unmatched = COALESCE($7::text[], unmatched),
                added_topics = COALESCE($8, added_topics),
                added_topic_ids = COALESCE($9::uuid[], added_topic_ids),
                applied_objective_id = COALESCE($10, applied_objective_id),
                source_text = COALESCE($11, source_text),
                analysis_notice = CASE WHEN $12::boolean THEN $13 ELSE analysis_notice END
          WHERE id = $1 AND user_id = $2`,
        [
          id,
          userId,
          patch.status,
          patch.failureReason ?? null,
          patch.headings ? [...patch.headings] : null,
          patch.matched ? JSON.stringify(patch.matched) : null,
          patch.unmatched ? [...patch.unmatched] : null,
          patch.addedTopics ?? null,
          patch.addedTopicIds ? [...patch.addedTopicIds] : null,
          patch.appliedObjectiveId ?? null,
          patch.sourceText ?? null,
          patch.analysisNotice !== undefined,
          patch.analysisNotice ?? null,
        ],
      ),
    );
  }

  find(
    userId: string,
    role: AccountRole,
    id: string,
  ): Promise<ContentImportRecord | null> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<ImportRow>(
        `SELECT ${COLUMNS} FROM learning.content_imports
          WHERE id = $1 AND user_id = $2`,
        [id, userId],
      );
      const row = result.rows[0];
      return row ? record(row) : null;
    });
  }

  sourceText(
    userId: string,
    role: AccountRole,
    id: string,
  ): Promise<string | null> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<{ source_text: string | null }>(
        `SELECT source_text FROM learning.content_imports WHERE id = $1 AND user_id = $2`,
        [id, userId],
      );
      return result.rows[0]?.source_text ?? null;
    });
  }

  listByAgentDocument(
    userId: string,
    role: AccountRole,
    agentDocumentId: string,
  ): Promise<ContentImportRecord[]> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<ImportRow>(
        `SELECT ${COLUMNS} FROM learning.content_imports
          WHERE user_id = $1 AND agent_document_id = $2
          ORDER BY created_at DESC LIMIT 20`,
        [userId, agentDocumentId],
      );
      return result.rows.map(record);
    });
  }

  topicsAddedByOthers(
    userId: string,
    role: AccountRole,
    id: string,
  ): Promise<string[]> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<{ topic_id: string }>(
        `SELECT DISTINCT unnest(added_topic_ids) AS topic_id
           FROM learning.content_imports
          WHERE user_id = $1 AND id <> $2 AND status = 'APLICADA'`,
        [userId, id],
      );
      return result.rows.map((row) => row.topic_id);
    });
  }

  listMine(
    userId: string,
    role: AccountRole,
    limit: number,
  ): Promise<ContentImportRecord[]> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<ImportRow>(
        `SELECT ${COLUMNS} FROM learning.content_imports
          WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
        [userId, limit],
      );
      return result.rows.map(record);
    });
  }

  suggest(
    userId: string,
    role: AccountRole,
    id: string,
    check: (others: number) => void,
  ): Promise<string | null> {
    return this.database.runAsUser(userId, role, async (client) => {
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtext('content_import_suggest:' || $1))",
        [userId],
      );
      const others = await client.query<{ count: string }>(
        `SELECT count(*) FROM learning.content_imports
          WHERE user_id = $1 AND suggested_at IS NOT NULL AND id <> $2`,
        [userId, id],
      );
      check(Number(others.rows[0]?.count ?? 0));
      // Sugerir de novo mantém a data do primeiro consentimento.
      const result = await client.query<{ suggested_at: Date }>(
        `UPDATE learning.content_imports
            SET suggested_at = COALESCE(suggested_at, now())
          WHERE id = $1 AND user_id = $2
          RETURNING suggested_at`,
        [id, userId],
      );
      return result.rows[0]?.suggested_at.toISOString() ?? null;
    });
  }

  withdrawSuggestion(
    userId: string,
    role: AccountRole,
    id: string,
  ): Promise<boolean> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query(
        `UPDATE learning.content_imports SET suggested_at = NULL
          WHERE id = $1 AND user_id = $2`,
        [id, userId],
      );
      return (result.rowCount ?? 0) > 0;
    });
  }

  erase(userId: string, role: AccountRole, id: string): Promise<boolean> {
    return this.database.runAsUser(userId, role, async (client) => {
      // Importação em leitura fica de fora: o processo em segundo plano reescreveria o conteúdo.
      const result = await client.query(
        `UPDATE learning.content_imports
            SET status = 'FALHOU',
                failure_reason = 'Importação apagada por você.',
                headings = '{}', matched = '[]'::jsonb, unmatched = '{}',
                added_topic_ids = '{}', suggested_at = NULL,
                source_text = NULL, analysis_notice = NULL
          WHERE id = $1 AND user_id = $2 AND status IN ('ANALISADA', 'APLICADA', 'FALHOU')`,
        [id, userId],
      );
      if ((result.rowCount ?? 0) === 0) return false;
      // BR-IMPORT-007: os assuntos pessoais que ela criou saem junto, na mesma transação.
      await client.query(
        `DELETE FROM learning.personal_topics WHERE import_id = $1 AND user_id = $2`,
        [id, userId],
      );
      return true;
    });
  }

  suggestions(adminId: string, days: number): Promise<ImportSuggestion[]> {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const result = await client.query<{
        id: string;
        kind: ImportKind;
        headings: string[];
        unmatched: number;
        suggested_at: Date;
      }>(
        `SELECT id, kind, headings, cardinality(unmatched) AS unmatched, suggested_at
           FROM learning.content_imports
          WHERE suggested_at >= now() - make_interval(days => $1)
          ORDER BY suggested_at DESC
          LIMIT 100`,
        [days],
      );
      return result.rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        headings: row.headings,
        unmatched: row.unmatched,
        suggestedAt: row.suggested_at.toISOString(),
      }));
    });
  }

  forReview(adminId: string, id: string): Promise<ImportForReview | null> {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const result = await client.query<{
        id: string;
        kind: ImportKind;
        status: ImportStatus;
        failure_reason: string | null;
        personal_name: string | null;
        headings: string[];
        matched: ImportMatch[];
        unmatched: string[];
        source_text: string | null;
        suggested_at: Date | null;
        created_at: Date;
        user_id: string;
        student_name: string | null;
        email: string;
        review_status: ImportReviewStatus | null;
        reviewed_at: Date | null;
        reviewer: string | null;
      }>(
        `SELECT i.id, i.kind, i.status, i.failure_reason, i.personal_name, i.headings,
                i.matched, i.unmatched, i.source_text, i.suggested_at, i.created_at,
                i.user_id, p.display_name AS student_name, u.email,
                i.review_status, i.reviewed_at, r.display_name AS reviewer
           FROM learning.content_imports i
           JOIN identity.users u ON u.id = i.user_id
           LEFT JOIN identity.student_profiles p ON p.user_id = i.user_id
           LEFT JOIN identity.student_profiles r ON r.user_id = i.reviewed_by
          WHERE i.id = $1`,
        [id],
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        kind: row.kind,
        status: row.status,
        failureReason: row.failure_reason,
        personalName: row.personal_name,
        headings: row.headings,
        matched: row.matched,
        unmatched: row.unmatched,
        sourceText: row.source_text,
        suggestedAt: row.suggested_at?.toISOString() ?? null,
        createdAt: row.created_at.toISOString(),
        student: {
          id: row.user_id,
          name: row.student_name ?? '',
          email: row.email,
        },
        review:
          row.review_status && row.reviewed_at
            ? {
                status: row.review_status,
                at: row.reviewed_at.toISOString(),
                by: row.reviewer,
              }
            : null,
      };
    });
  }

  review(
    adminId: string,
    id: string,
    status: ImportReviewStatus,
    reason: string,
  ): Promise<boolean> {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const result = await client.query(
        `UPDATE learning.content_imports
            SET review_status = $2, reviewed_by = $3, reviewed_at = now()
          WHERE id = $1 RETURNING id`,
        [id, status, adminId],
      );
      if (result.rows.length === 0) return false;
      await client.query(
        `INSERT INTO platform.admin_actions (admin_id, action, target_type, target_id, reason)
         VALUES ($1, $2, 'CONTENT_IMPORT', $3, $4)`,
        [
          adminId,
          status === 'APPROVED'
            ? 'APPROVE_CONTENT_IMPORT'
            : 'REJECT_CONTENT_IMPORT',
          id,
          reason,
        ],
      );
      return true;
    });
  }

  catalogTopics(userId: string, role: AccountRole) {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<{
        id: string;
        name: string;
        subject: string;
      }>(
        `SELECT t.id, t.name, s.name AS subject
           FROM catalog.topics t
           JOIN catalog.subjects s ON s.id = t.subject_id AND s.active
          WHERE t.active`,
      );
      return result.rows;
    });
  }

  gaps(adminId: string, days: number): Promise<ImportGap[]> {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const result = await client.query<{
        term: string;
        accounts: string;
        requests: string;
        last_seen_at: Date;
      }>(
        `SELECT lower(term) AS term,
                count(DISTINCT i.user_id) AS accounts,
                count(*) AS requests,
                max(i.created_at) AS last_seen_at
           FROM learning.content_imports i,
                unnest(i.unmatched) AS term
          WHERE i.created_at >= now() - make_interval(days => $1)
          GROUP BY 1
         -- Um título pedido por uma conta só pode trazer texto pessoal: só aparece com 2 ou mais.
         HAVING count(DISTINCT i.user_id) >= 2
          ORDER BY accounts DESC, requests DESC, last_seen_at DESC
          LIMIT 200`,
        [days],
      );
      return result.rows.map((row) => ({
        term: row.term,
        accounts: Number(row.accounts),
        requests: Number(row.requests),
        lastSeenAt: row.last_seen_at.toISOString(),
      }));
    });
  }
}
