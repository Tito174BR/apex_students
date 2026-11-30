import type { AccountRole } from '../../core/ports/auth-repository.js';
import type {
  TermsHistoryRow,
  TermsRecipient,
  TermsRepository,
  TermsVersion,
} from '../../core/ports/terms-repository.js';
import {
  TERMS_EMAIL_ATTEMPTS,
  nextTermsVersion,
} from '../../core/legal/terms.js';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

interface VersionRow {
  version: string;
  body: string;
  summary: string;
  published_at: Date | string;
}

const iso = (value: Date | string) => new Date(value).toISOString();
const view = (row: VersionRow): TermsVersion => ({
  version: row.version,
  body: row.body,
  summary: row.summary,
  publishedAt: iso(row.published_at),
});

export class PostgresTermsRepository implements TermsRepository {
  constructor(
    private readonly database: RlsDatabaseContext,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  current(): Promise<TermsVersion | null> {
    return this.database.runAsService(async (client) => {
      const result = await client.query<VersionRow>(
        `SELECT version, body, summary, published_at
           FROM platform.terms_versions ORDER BY published_at DESC, version DESC LIMIT 1`,
      );
      return result.rows[0] ? view(result.rows[0]) : null;
    });
  }

  history(adminId: string, limit: number): Promise<TermsHistoryRow[]> {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const result = await client.query<{
        version: string;
        summary: string;
        published_at: Date | string;
        name: string | null;
        pending: string;
      }>(
        `SELECT t.version, t.summary, t.published_at, p.display_name AS name,
                (SELECT count(*) FROM identity.users u
                  WHERE u.status = 'ACTIVE' AND u.deleted_at IS NULL
                    AND NOT EXISTS (SELECT 1 FROM identity.consents c
                                     WHERE c.user_id = u.id AND c.document = 'TERMS'
                                       AND c.version = t.version)) AS pending
           FROM platform.terms_versions t
           LEFT JOIN identity.student_profiles p ON p.user_id = t.published_by
          ORDER BY t.published_at DESC, t.version DESC LIMIT $1`,
        [limit],
      );
      return result.rows.map((row) => ({
        version: row.version,
        summary: row.summary,
        publishedAt: iso(row.published_at),
        publishedByName: row.name,
        pendingAcceptance: Number(row.pending),
      }));
    });
  }

  publish(
    adminId: string,
    input: { body: string; summary: string },
  ): Promise<TermsVersion> {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const existing = await client.query<{ version: string }>(
        `SELECT version FROM platform.terms_versions`,
      );
      const version = nextTermsVersion(
        this.clock(),
        existing.rows.map((row) => row.version),
      );
      const result = await client.query<VersionRow>(
        `INSERT INTO platform.terms_versions (version, body, summary, published_by)
         VALUES ($1, $2, $3, $4) RETURNING version, body, summary, published_at`,
        [version, input.body, input.summary, adminId],
      );
      await client.query(
        `INSERT INTO platform.admin_actions (admin_id, action, target_type, target_id, reason)
         VALUES ($1, 'PUBLISH_TERMS', 'TERMS', $2, $3)`,
        [adminId, version, input.summary],
      );
      return view(result.rows[0]!);
    });
  }

  accept(
    userId: string,
    role: AccountRole,
    version: string,
    meta: { ipAddress: string | null; userAgent: string | null },
  ): Promise<void> {
    return this.database.runAsUser(userId, role, async (client) => {
      await client.query(
        `INSERT INTO identity.consents (user_id, document, version, ip_address, user_agent)
         VALUES ($1, 'TERMS', $2, $3, $4) ON CONFLICT (user_id, document, version) DO NOTHING`,
        [userId, version, meta.ipAddress, meta.userAgent],
      );
    });
  }

  pendingNotices(version: string, limit: number): Promise<TermsRecipient[]> {
    return this.database.runAsService(async (client) => {
      const result = await client.query<{
        id: string;
        email: string;
        name: string;
      }>(
        `SELECT u.id, u.email, COALESCE(p.display_name, '') AS name
           FROM identity.users u
           LEFT JOIN identity.student_profiles p ON p.user_id = u.id
          WHERE u.status = 'ACTIVE' AND u.email_verified_at IS NOT NULL AND u.deleted_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM identity.consents c
                             WHERE c.user_id = u.id AND c.document = 'TERMS' AND c.version = $1)
            AND NOT EXISTS (SELECT 1 FROM platform.terms_notices n
                             WHERE n.user_id = u.id AND n.version = $1
                               AND (n.emailed_at IS NOT NULL OR n.attempts >= $3))
          ORDER BY u.created_at LIMIT $2`,
        [version, limit, TERMS_EMAIL_ATTEMPTS],
      );
      return result.rows.map((row) => ({
        userId: row.id,
        email: row.email,
        name: row.name,
      }));
    });
  }

  recordNotice(version: string, userId: string, sent: boolean): Promise<void> {
    return this.database.runAsService(async (client) => {
      await client.query(
        `INSERT INTO platform.terms_notices AS n (version, user_id, emailed_at, attempts)
         VALUES ($1, $2, CASE WHEN $3 THEN now() END, 1)
         ON CONFLICT (version, user_id) DO UPDATE
           SET attempts = n.attempts + 1,
               emailed_at = CASE WHEN $3 THEN now() ELSE n.emailed_at END`,
        [version, userId, sent],
      );
    });
  }
}
