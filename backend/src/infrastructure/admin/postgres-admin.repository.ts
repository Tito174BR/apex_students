import { bannedEmailKey } from '../../core/identity/account-deletion.js';
import type {
  FeedbackStatus,
  ReportOutcome,
} from '../../core/admin/admin-policy.js';
import type {
  AdminActionRow,
  AdminClosedBeta,
  AdminFeedbackRow,
  AdminSentEmailRow,
  AdminEmailRecord,
  AdminOverview,
  AdminReportRow,
  AdminRepository,
  AdminUserDetail,
  AdminUserRow,
} from '../../core/ports/admin-repository.js';
import { effectivePlan } from '../../core/subscription/beta.js';
import { isClosedBetaMember } from '../../core/subscription/closed-beta.js';
import { panelAreasOf, type PanelArea } from '../../core/admin/panel-access.js';
import type { SubscriptionPlan } from '../../core/subscription/plan-catalog.js';
import {
  RawSqlClient,
  RlsDatabaseContext,
} from '../../platform/database/rls-database-context.js';

type Row = Record<string, unknown>;
const iso = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : String(value);
const isoOrNull = (value: unknown): string | null =>
  value == null ? null : iso(value);
const int = (value: unknown): number => Number(value ?? 0);
const sentEmailRow = (r: Row): AdminSentEmailRow => ({
  id: String(r.id),
  to: String(r.to_address),
  cc: (r.cc_address as string | null) ?? null,
  subject: String(r.subject),
  sentAt: iso(r.sent_at),
});

// O que conta para o closed beta é o que aconteceu entre o convite e o encerramento.
const IN_PERIOD = (column: string) =>
  `${column} >= i.invited_at AND ${column} < COALESCE(i.ended_at, 'infinity'::timestamptz)`;

const USER_COLUMNS = `
  u.id, u.email, u.role, u.status, u.plan, u.email_verified_at, u.created_at,
  p.display_name, p.username, p.birth_date,
  b.plan AS beta_plan, b.enrolled_at AS beta_enrolled_at, b.expires_at AS beta_expires_at`;
const USER_FROM = `
  FROM identity.users u
  JOIN identity.student_profiles p ON p.user_id = u.id
  LEFT JOIN identity.beta_enrollments b ON b.user_id = u.id`;

function mapUser(row: Row): AdminUserRow {
  const beta =
    row.beta_plan && row.beta_enrolled_at && row.beta_expires_at
      ? {
          plan: row.beta_plan as SubscriptionPlan,
          enrolledAt: new Date(row.beta_enrolled_at as Date | string),
          expiresAt: new Date(row.beta_expires_at as Date | string),
        }
      : null;
  const paidPlan = row.plan as SubscriptionPlan;
  return {
    id: String(row.id),
    name: String(row.display_name),
    email: String(row.email),
    username: String(row.username ?? ''),
    role: String(row.role),
    status: String(row.status),
    plan: effectivePlan(paidPlan, beta, new Date()),
    paidPlan,
    betaUntil: beta ? beta.expiresAt.toISOString() : null,
    emailVerified: row.email_verified_at != null,
    createdAt: iso(row.created_at),
  };
}

export class PostgresAdminRepository implements AdminRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  /** O papel ADMIN é privilegiado nas políticas de RLS; é por isso que as consultas enxergam todas as contas. */
  private run<T>(
    adminId: string,
    operation: (client: RawSqlClient) => Promise<T>,
  ) {
    return this.database.runAsUser(adminId, 'ADMIN', operation);
  }

  overview(adminId: string): Promise<AdminOverview> {
    return this.run(adminId, async (client) => {
      const monthStart = `date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'`;
      const result = await client.query<Row>(
        `SELECT
           (SELECT count(*) FROM identity.users WHERE deleted_at IS NULL) AS users_total,
           (SELECT count(*) FROM identity.users WHERE created_at > now() - interval '7 days') AS users_new,
           (SELECT count(*) FROM identity.users WHERE status = 'SUSPENDED') AS users_suspended,
           (SELECT count(*) FROM identity.users WHERE status = 'PENDING' OR email_verified_at IS NULL) AS users_pending,
           (SELECT count(*) FROM identity.users u
              LEFT JOIN identity.beta_enrollments b ON b.user_id = u.id AND b.expires_at > now()
             WHERE COALESCE(b.plan, u.plan) = 'free') AS plan_free,
           (SELECT count(*) FROM identity.users u
              LEFT JOIN identity.beta_enrollments b ON b.user_id = u.id AND b.expires_at > now()
             WHERE COALESCE(b.plan, u.plan) = 'pro') AS plan_pro,
           (SELECT count(*) FROM identity.users u
              LEFT JOIN identity.beta_enrollments b ON b.user_id = u.id AND b.expires_at > now()
             WHERE COALESCE(b.plan, u.plan) = 'apex') AS plan_apex,
           (SELECT count(*) FROM identity.beta_enrollments) AS beta_enrolled,
           (SELECT count(*) FROM identity.beta_enrollments WHERE expires_at > now()) AS beta_active,
           (SELECT COALESCE(sum(prompt_tokens + completion_tokens), 0) FROM ai.usage_events
             WHERE success AND created_at >= ${monthStart}) AS tokens_month,
           (SELECT count(DISTINCT student_id) FROM ai.usage_events
             WHERE success AND created_at >= ${monthStart}) AS ai_users_month,
           (SELECT count(*) FROM social.message_reports WHERE resolved_at IS NULL) AS open_reports,
           (SELECT count(DISTINCT user_id) FROM social.message_safety_events
             WHERE created_at > now() - interval '30 days') AS users_at_risk,
           (SELECT count(*) FROM platform.feedback WHERE status = 'NEW') AS feedback_new`,
      );
      const r = result.rows[0] ?? {};
      return {
        users: {
          total: int(r.users_total),
          newLast7Days: int(r.users_new),
          suspended: int(r.users_suspended),
          pendingEmail: int(r.users_pending),
        },
        plans: {
          free: int(r.plan_free),
          pro: int(r.plan_pro),
          apex: int(r.plan_apex),
        },
        beta: { enrolled: int(r.beta_enrolled), active: int(r.beta_active) },
        ai: {
          tokensThisMonth: int(r.tokens_month),
          usersThisMonth: int(r.ai_users_month),
        },
        moderation: {
          openReports: int(r.open_reports),
          usersAtRisk: int(r.users_at_risk),
        },
        feedback: { new: int(r.feedback_new) },
      };
    });
  }

  listUsers(
    adminId: string,
    filter: {
      search: string;
      status: string | null;
      page: { offset: number; pageSize: number };
    },
  ) {
    return this.run(adminId, async (client) => {
      const where: string[] = ['u.deleted_at IS NULL'];
      const bind: unknown[] = [];
      if (filter.search) {
        bind.push(`%${filter.search}%`);
        where.push(
          `(u.email ILIKE $${bind.length} OR p.display_name ILIKE $${bind.length} OR p.username ILIKE $${bind.length})`,
        );
      }
      if (filter.status) {
        bind.push(filter.status);
        where.push(`u.status = $${bind.length}::identity.user_status`);
      }
      const clause = where.join(' AND ');
      const total = await client.query<{ n: string }>(
        `SELECT count(*) AS n ${USER_FROM} WHERE ${clause}`,
        bind,
      );
      const rows = await client.query<Row>(
        `SELECT ${USER_COLUMNS} ${USER_FROM} WHERE ${clause}
          ORDER BY u.created_at DESC
          LIMIT ${filter.page.pageSize} OFFSET ${filter.page.offset}`,
        bind,
      );
      return { items: rows.rows.map(mapUser), total: int(total.rows[0]?.n) };
    });
  }

  userDetail(adminId: string, userId: string): Promise<AdminUserDetail | null> {
    return this.run(adminId, async (client) => {
      const user = await client.query<Row>(
        `SELECT ${USER_COLUMNS} ${USER_FROM} WHERE u.id = $1 AND u.deleted_at IS NULL`,
        [userId],
      );
      const row = user.rows[0];
      if (!row) return null;
      const extras = await client.query<Row>(
        `SELECT
           (SELECT count(*) FROM social.message_safety_events WHERE user_id = $1 AND kind = 'IMAGE_STRIKE') AS image_strikes,
           (SELECT count(*) FROM social.message_safety_events WHERE user_id = $1 AND kind = 'SEXUAL_BLOCKED') AS message_blocks,
           (SELECT count(*) FROM social.message_safety_events WHERE user_id = $1 AND kind = 'CONTACT_EXCHANGE') AS contact_warnings,
           (SELECT count(*) FROM social.message_reports r JOIN social.messages m ON m.id = r.message_id WHERE m.sender_id = $1) AS reports_against,
           (SELECT count(*) FROM platform.feedback WHERE user_id = $1) AS feedback_count,
           (SELECT max(created_at) FROM identity.auth_sessions WHERE user_id = $1) AS last_session,
           (SELECT reason FROM identity.account_bans WHERE user_id = $1) AS ban_reason,
           (SELECT banned_at FROM identity.account_bans WHERE user_id = $1) AS banned_at`,
        [userId],
      );
      const e = extras.rows[0] ?? {};
      const actions = await this.actions(
        client,
        'WHERE a.target_type = $1 AND a.target_id = $2',
        ['USER', userId],
        10,
      );
      return {
        ...mapUser(row),
        birthDate: row.birth_date ? iso(row.birth_date).slice(0, 10) : null,
        ban: e.ban_reason
          ? { reason: String(e.ban_reason), bannedAt: iso(e.banned_at) }
          : null,
        strikes: {
          imageStrikes: int(e.image_strikes),
          messageBlocks: int(e.message_blocks),
          contactWarnings: int(e.contact_warnings),
          reportsAgainst: int(e.reports_against),
        },
        feedbackCount: int(e.feedback_count),
        lastSessionAt: isoOrNull(e.last_session),
        recentActions: actions,
      };
    });
  }

  suspendUser(
    adminId: string,
    userId: string,
    reason: string,
  ): Promise<boolean> {
    return this.run(adminId, (client) =>
      this.suspend(
        client,
        adminId,
        userId,
        reason,
        'USER',
        userId,
        'SUSPEND_USER',
      ),
    );
  }

  reactivateUser(
    adminId: string,
    userId: string,
    reason: string,
  ): Promise<boolean> {
    return this.run(adminId, async (client) => {
      const owner = await client.query<{ email: string }>(
        `UPDATE identity.users SET status = 'ACTIVE', updated_at = now()
          WHERE id = $1 AND status = 'SUSPENDED' RETURNING email`,
        [userId],
      );
      if (!owner.rows[0]) return false;
      await client.query(
        'DELETE FROM identity.account_bans WHERE user_id = $1',
        [userId],
      );
      await client.query(
        'DELETE FROM identity.banned_emails WHERE email_hash = $1',
        [bannedEmailKey(owner.rows[0].email)],
      );
      await this.audit(
        client,
        adminId,
        'REACTIVATE_USER',
        'USER',
        userId,
        reason,
      );
      return true;
    });
  }

  revokeUserSessions(
    adminId: string,
    userId: string,
    reason: string,
  ): Promise<number> {
    return this.run(adminId, async (client) => {
      const revoked = await this.revokeSessions(client, userId);
      await this.audit(
        client,
        adminId,
        'REVOKE_USER_SESSIONS',
        'USER',
        userId,
        reason,
      );
      return revoked;
    });
  }

  resetUserMfa(
    adminId: string,
    userId: string,
    reason: string,
  ): Promise<number> {
    return this.run(adminId, async (client) => {
      const factors = await client.query(
        'DELETE FROM identity.mfa_factors WHERE user_id = $1 RETURNING id',
        [userId],
      );
      await client.query(
        'DELETE FROM identity.mfa_recovery_codes WHERE user_id = $1',
        [userId],
      );
      await client.query(
        'DELETE FROM identity.mfa_challenges WHERE user_id = $1',
        [userId],
      );
      await this.revokeSessions(client, userId);
      await this.audit(
        client,
        adminId,
        'RESET_USER_MFA',
        'USER',
        userId,
        reason,
      );
      return factors.rows.length;
    });
  }

  listReports(
    adminId: string,
    filter: { open: boolean; page: { offset: number; pageSize: number } },
  ) {
    return this.run(adminId, async (client) => {
      const clause = filter.open
        ? 'r.resolved_at IS NULL'
        : 'r.resolved_at IS NOT NULL';
      const total = await client.query<{ n: string }>(
        `SELECT count(*) AS n FROM social.message_reports r WHERE ${clause}`,
      );
      const rows = await client.query<Row>(
        `SELECT r.message_id, r.user_id AS reporter_id, rp.name AS reporter_name, r.reason,
                r.created_at, r.resolution, r.resolved_at,
                m.sender_id AS author_id, ap.name AS author_name, m.body, m.safety_flags,
                u.status AS author_status
           FROM social.message_reports r
           JOIN social.messages m ON m.id = r.message_id
           JOIN social.profiles rp ON rp.user_id = r.user_id
           JOIN social.profiles ap ON ap.user_id = m.sender_id
           JOIN identity.users u ON u.id = m.sender_id
          WHERE ${clause}
          ORDER BY r.created_at DESC
          LIMIT ${filter.page.pageSize} OFFSET ${filter.page.offset}`,
      );
      const items: AdminReportRow[] = rows.rows.map((r) => ({
        messageId: String(r.message_id),
        reporterId: String(r.reporter_id),
        reporterName: String(r.reporter_name),
        authorId: String(r.author_id),
        authorName: String(r.author_name),
        authorStatus: String(r.author_status),
        body: String(r.body),
        safetyFlags: (r.safety_flags as string[] | null) ?? [],
        reason: String(r.reason ?? ''),
        reportedAt: iso(r.created_at),
        resolution: (r.resolution as ReportOutcome | null) ?? null,
        resolvedAt: isoOrNull(r.resolved_at),
      }));
      return { items, total: int(total.rows[0]?.n) };
    });
  }

  resolveReport(
    adminId: string,
    input: {
      messageId: string;
      reporterId: string;
      outcome: ReportOutcome;
      reason: string;
    },
  ) {
    return this.run(adminId, async (client) => {
      const report = await client.query<{ author_id: string }>(
        `UPDATE social.message_reports r
            SET resolved_at = now(), resolved_by = $3, resolution = $4
           FROM social.messages m
          WHERE r.message_id = $1 AND r.user_id = $2 AND r.resolved_at IS NULL
            AND m.id = r.message_id
        RETURNING m.sender_id AS author_id`,
        [input.messageId, input.reporterId, adminId, input.outcome],
      );
      const authorId = report.rows[0]?.author_id;
      if (!authorId) return null;
      await this.audit(
        client,
        adminId,
        input.outcome === 'DISMISSED' ? 'DISMISS_REPORT' : 'RESOLVE_REPORT',
        'MESSAGE_REPORT',
        `${input.messageId}:${input.reporterId}`,
        input.reason,
      );
      let suspended = false;
      if (input.outcome === 'AUTHOR_SUSPENDED') {
        suspended = await this.suspend(
          client,
          adminId,
          authorId,
          input.reason,
          'MESSAGE_REPORT',
          `${input.messageId}:${input.reporterId}`,
          'SUSPEND_USER',
        );
      }
      return { authorId, suspended };
    });
  }

  listFeedback(
    adminId: string,
    filter: {
      status: FeedbackStatus | null;
      page: { offset: number; pageSize: number };
    },
  ) {
    return this.run(adminId, async (client) => {
      const bind: unknown[] = [];
      let clause = 'TRUE';
      if (filter.status) {
        bind.push(filter.status);
        clause = `f.status = $1`;
      }
      const total = await client.query<{ n: string }>(
        `SELECT count(*) AS n FROM platform.feedback f WHERE ${clause}`,
        bind,
      );
      const rows = await client.query<Row>(
        `SELECT f.id, f.user_id, p.display_name, f.category, f.message, f.page, f.status, f.created_at,
                f.screenshot_key IS NOT NULL AS has_screenshot
           FROM platform.feedback f
           JOIN identity.student_profiles p ON p.user_id = f.user_id
          WHERE ${clause}
          ORDER BY f.created_at DESC
          LIMIT ${filter.page.pageSize} OFFSET ${filter.page.offset}`,
        bind,
      );
      const items: AdminFeedbackRow[] = rows.rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        userName: String(r.display_name),
        category: String(r.category),
        message: String(r.message),
        page: (r.page as string | null) ?? null,
        status: r.status as FeedbackStatus,
        hasScreenshot: r.has_screenshot === true,
        createdAt: iso(r.created_at),
      }));
      return { items, total: int(total.rows[0]?.n) };
    });
  }

  feedbackScreenshot(adminId: string, feedbackId: string) {
    return this.run(adminId, async (client) => {
      const result = await client.query<{
        screenshot_key: string | null;
        screenshot_type: string | null;
      }>(
        `SELECT screenshot_key, screenshot_type FROM platform.feedback WHERE id = $1`,
        [feedbackId],
      );
      const row = result.rows[0];
      return row?.screenshot_key && row.screenshot_type
        ? { key: row.screenshot_key, contentType: row.screenshot_type }
        : null;
    });
  }

  listSentEmails(adminId: string, page: { offset: number; pageSize: number }) {
    return this.run(adminId, async (client) => {
      const total = await client.query<{ n: string }>(
        `SELECT count(*) AS n FROM platform.sent_emails`,
      );
      const rows = await client.query<Row>(
        `SELECT id, to_address, cc_address, subject, sent_at
           FROM platform.sent_emails
          ORDER BY sent_at DESC
          LIMIT ${page.pageSize} OFFSET ${page.offset}`,
      );
      return {
        items: rows.rows.map(sentEmailRow),
        total: int(total.rows[0]?.n),
      };
    });
  }

  sentEmail(adminId: string, id: string) {
    return this.run(adminId, async (client) => {
      const rows = await client.query<Row>(
        `SELECT id, to_address, cc_address, subject, text_body, html_body, message_id, sent_at
           FROM platform.sent_emails WHERE id = $1`,
        [id],
      );
      const r = rows.rows[0];
      if (!r) return null;
      return {
        ...sentEmailRow(r),
        text: String(r.text_body),
        html: (r.html_body as string | null) ?? null,
        messageId: (r.message_id as string | null) ?? null,
      };
    });
  }

  recordSentEmail(
    adminId: string,
    email: AdminEmailRecord,
    messageId: string | null,
    reason: string,
  ) {
    return this.run(adminId, async (client) => {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO platform.sent_emails (to_address, cc_address, subject, text_body, html_body, message_id)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [email.to, email.cc, email.subject, email.text, email.html, messageId],
      );
      await this.audit(
        client,
        adminId,
        'SEND_EMAIL',
        'EMAIL',
        inserted.rows[0].id,
        reason,
      );
    });
  }

  setFeedbackStatus(
    adminId: string,
    feedbackId: string,
    status: FeedbackStatus,
  ) {
    return this.run(adminId, async (client) => {
      const updated = await client.query(
        `UPDATE platform.feedback
            SET status = $2, handled_by = $3, handled_at = now()
          WHERE id = $1`,
        [feedbackId, status, adminId],
      );
      if (updated.rowCount !== 1) return false;
      await this.audit(
        client,
        adminId,
        'SET_FEEDBACK_STATUS',
        'FEEDBACK',
        feedbackId,
        status,
      );
      return true;
    });
  }

  closedBeta(adminId: string): Promise<AdminClosedBeta> {
    return this.run(adminId, async (client) => {
      // shortcut: lista sem paginação (grupo pequeno, até 500 convites); paginar se crescer.
      const members = await client.query<Row>(
        `SELECT i.id, i.email, i.invited_at, i.welcome_seen_at, i.ended_at,
                ip.display_name AS invited_by,
                u.id AS user_id, u.email_verified_at, p.display_name, p.username,
                (SELECT max(created_at) FROM identity.auth_sessions WHERE user_id = u.id) AS last_session,
                (SELECT count(*) FROM learning.study_sessions s
                  WHERE s.student_id = u.id AND ${IN_PERIOD('s.started_at')}) AS study_sessions,
                (SELECT count(*) FROM learning.attempts a
                  WHERE a.student_id = u.id AND ${IN_PERIOD('a.created_at')}) AS attempts,
                (SELECT COALESCE(sum(e.prompt_tokens + e.completion_tokens), 0) FROM ai.usage_events e
                  WHERE e.student_id = u.id AND e.success AND ${IN_PERIOD('e.created_at')}) AS ai_tokens,
                (SELECT count(*) FROM platform.feedback f
                  WHERE f.user_id = u.id AND ${IN_PERIOD('f.created_at')}) AS feedback_count,
                (SELECT count(*) FROM platform.support_tickets t
                  WHERE lower(t.requester_email) = i.email AND ${IN_PERIOD('t.created_at')}) AS ticket_count
           FROM identity.closed_beta_invites i
           LEFT JOIN identity.student_profiles ip ON ip.user_id = i.invited_by
           LEFT JOIN identity.users u ON lower(u.email) = i.email AND u.deleted_at IS NULL
           LEFT JOIN identity.student_profiles p ON p.user_id = u.id
          ORDER BY (i.ended_at IS NULL) DESC, i.invited_at DESC
          LIMIT 500`,
      );
      const activity = await client.query<Row>(
        `SELECT * FROM (
           SELECT 'FEEDBACK' AS kind, f.id::text AS id, i.email, p.display_name AS name,
                  f.category, f.message AS text, f.status, f.created_at
             FROM platform.feedback f
             JOIN identity.users u ON u.id = f.user_id
             JOIN identity.student_profiles p ON p.user_id = u.id
             JOIN identity.closed_beta_invites i ON i.email = lower(u.email) AND ${IN_PERIOD('f.created_at')}
           UNION ALL
           SELECT 'TICKET', t.id::text, i.email, t.requester_name, t.category, t.subject, t.status, t.created_at
             FROM platform.support_tickets t
             JOIN identity.closed_beta_invites i ON i.email = lower(t.requester_email) AND ${IN_PERIOD('t.created_at')}
         ) a
         ORDER BY created_at DESC
         LIMIT 50`,
      );
      const actions = await this.actions(
        client,
        'WHERE a.target_type = $1',
        ['CLOSED_BETA'],
        30,
      );
      const gate = await client.query<Row>(
        `SELECT enabled, reason, updated_at FROM platform.closed_beta_gate`,
      );
      return {
        gate: {
          enabled: gate.rows[0]?.enabled === true,
          reason: (gate.rows[0]?.reason as string | null) ?? null,
          updatedAt: iso(gate.rows[0]?.updated_at),
        },
        members: members.rows.map((r) => {
          const hasAccount = r.user_id != null;
          const member =
            hasAccount &&
            isClosedBetaMember({
              emailVerified: r.email_verified_at != null,
              openInvite: r.ended_at == null,
            });
          return {
            id: String(r.id),
            email: String(r.email),
            status:
              r.ended_at != null ? 'ENDED' : member ? 'ACTIVE' : 'INVITED',
            invitedAt: iso(r.invited_at),
            invitedBy: (r.invited_by as string | null) ?? null,
            welcomeSeenAt: isoOrNull(r.welcome_seen_at),
            endedAt: isoOrNull(r.ended_at),
            user: hasAccount
              ? {
                  id: String(r.user_id),
                  name: String(r.display_name),
                  username: String(r.username ?? ''),
                  lastSessionAt: isoOrNull(r.last_session),
                  studySessions: int(r.study_sessions),
                  attempts: int(r.attempts),
                  aiTokens: int(r.ai_tokens),
                  feedbackCount: int(r.feedback_count),
                  ticketCount: int(r.ticket_count),
                }
              : null,
          };
        }),
        activity: activity.rows.map((r) => ({
          kind: r.kind as 'FEEDBACK' | 'TICKET',
          id: String(r.id),
          email: String(r.email),
          name: String(r.name),
          category: String(r.category),
          text: String(r.text),
          status: String(r.status),
          createdAt: iso(r.created_at),
        })),
        actions,
      };
    });
  }

  inviteClosedBeta(adminId: string, email: string, tokenHash: string) {
    return this.run(adminId, async (client) => {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO identity.closed_beta_invites (email, invited_by, token_hash)
         VALUES ($1, $2, $3)
         ON CONFLICT (email) WHERE ended_at IS NULL DO NOTHING
         RETURNING id`,
        [email, adminId, tokenHash],
      );
      const id = inserted.rows[0]?.id;
      if (!id) return null;
      await this.audit(
        client,
        adminId,
        'INVITE_CLOSED_BETA',
        'CLOSED_BETA',
        id,
        null,
      );
      return { id };
    });
  }

  resendClosedBetaInvite(adminId: string, inviteId: string, tokenHash: string) {
    return this.run(adminId, async (client) => {
      const updated = await client.query<{ email: string }>(
        `UPDATE identity.closed_beta_invites SET token_hash = $2
          WHERE id = $1 AND ended_at IS NULL
          RETURNING email`,
        [inviteId, tokenHash],
      );
      const email = updated.rows[0]?.email;
      if (!email) return null;
      await this.audit(
        client,
        adminId,
        'RESEND_CLOSED_BETA',
        'CLOSED_BETA',
        inviteId,
        null,
      );
      return { email };
    });
  }

  removeClosedBeta(adminId: string, inviteId: string, reason: string) {
    return this.run(adminId, async (client) => {
      const updated = await client.query(
        `UPDATE identity.closed_beta_invites SET ended_at = now(), ended_by = $2
          WHERE id = $1 AND ended_at IS NULL`,
        [inviteId, adminId],
      );
      if (updated.rowCount !== 1) return false;
      await this.audit(
        client,
        adminId,
        'REMOVE_CLOSED_BETA',
        'CLOSED_BETA',
        inviteId,
        reason,
      );
      return true;
    });
  }

  endClosedBeta(adminId: string, reason: string) {
    return this.run(adminId, async (client) => {
      const updated = await client.query(
        `UPDATE identity.closed_beta_invites SET ended_at = now(), ended_by = $1
          WHERE ended_at IS NULL`,
        [adminId],
      );
      const ended = updated.rowCount;
      await this.audit(
        client,
        adminId,
        'END_CLOSED_BETA',
        'CLOSED_BETA',
        'ALL',
        reason,
      );
      return ended;
    });
  }

  setClosedBetaGate(adminId: string, enabled: boolean, reason: string) {
    return this.run(adminId, async (client) => {
      await client.query(
        `UPDATE platform.closed_beta_gate SET enabled = $1, reason = $2, updated_by = $3`,
        [enabled, reason, adminId],
      );
      await this.audit(
        client,
        adminId,
        enabled ? 'ENABLE_CLOSED_BETA_GATE' : 'DISABLE_CLOSED_BETA_GATE',
        'CLOSED_BETA',
        'GATE',
        reason,
      );
    });
  }

  listActions(adminId: string, limit: number): Promise<AdminActionRow[]> {
    return this.run(adminId, (client) => this.actions(client, '', [], limit));
  }

  // --- internos ------------------------------------------------------------------

  private async suspend(
    client: RawSqlClient,
    adminId: string,
    userId: string,
    reason: string,
    auditTargetType: 'USER' | 'MESSAGE_REPORT',
    auditTargetId: string,
    action: string,
  ): Promise<boolean> {
    const owner = await client.query<{ email: string }>(
      `UPDATE identity.users SET status = 'SUSPENDED', updated_at = now()
        WHERE id = $1 AND status = 'ACTIVE' AND role NOT IN ('ADMIN', 'SERVICE')
        RETURNING email`,
      [userId],
    );
    if (!owner.rows[0]) return false;
    await client.query(
      `UPDATE identity.auth_sessions SET revoked_at = COALESCE(revoked_at, now()) WHERE user_id = $1`,
      [userId],
    );
    await client.query(
      `INSERT INTO identity.account_bans (user_id, reason) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET reason = EXCLUDED.reason, banned_at = now()`,
      [userId, `Admin: ${reason}`.slice(0, 200)],
    );
    await client.query(
      `INSERT INTO identity.banned_emails (email_hash) VALUES ($1) ON CONFLICT DO NOTHING`,
      [bannedEmailKey(owner.rows[0].email)],
    );
    await this.audit(
      client,
      adminId,
      action,
      auditTargetType,
      auditTargetId,
      reason,
    );
    return true;
  }

  panelAccess(adminId: string) {
    return this.run(adminId, async (client) => {
      const result = await client.query<{
        id: string;
        name: string;
        email: string;
        role: string;
        status: string;
        email_verified_at: Date | string | null;
        areas: string[] | null;
        granted_by_name: string | null;
        updated_at: Date | string | null;
      }>(
        `SELECT u.id, p.display_name AS name, u.email, u.role, u.status,
                u.email_verified_at, pa.areas, g.display_name AS granted_by_name,
                pa.updated_at
           FROM identity.users u
           JOIN identity.student_profiles p ON p.user_id = u.id
           LEFT JOIN platform.panel_access pa ON pa.user_id = u.id
           LEFT JOIN identity.student_profiles g ON g.user_id = pa.granted_by
          WHERE u.role = 'ADMIN' OR pa.user_id IS NOT NULL
          ORDER BY (u.role = 'ADMIN') DESC, p.display_name
          LIMIT 200`,
      );
      // shortcut: até 200 contas com acesso, sem paginação; paginar se a equipe crescer.
      return result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        status: row.status,
        areas: panelAreasOf(
          {
            role: row.role,
            status: row.status,
            emailVerifiedAt: isoOrNull(row.email_verified_at),
          },
          row.areas ?? [],
        ),
        grantedByName: row.granted_by_name,
        updatedAt: isoOrNull(row.updated_at),
      }));
    });
  }

  findPanelAccessTarget(adminId: string, email: string) {
    return this.run(adminId, async (client) => {
      const result = await client.query<{
        id: string;
        role: string;
        status: string;
        email_verified_at: Date | string | null;
      }>(
        `SELECT id, role, status, email_verified_at FROM identity.users
          WHERE lower(email) = $1 LIMIT 1`,
        [email],
      );
      const row = result.rows[0];
      return row
        ? {
            id: row.id,
            role: row.role,
            status: row.status,
            emailVerifiedAt: isoOrNull(row.email_verified_at),
          }
        : null;
    });
  }

  setPanelAccess(
    adminId: string,
    userId: string,
    areas: readonly PanelArea[],
    reason: string,
  ) {
    return this.run(adminId, async (client) => {
      if (areas.length === 0) {
        await client.query(
          'DELETE FROM platform.panel_access WHERE user_id = $1',
          [userId],
        );
      } else {
        await client.query(
          `INSERT INTO platform.panel_access (user_id, areas, granted_by)
           VALUES ($1, $2::text[], $3)
           ON CONFLICT (user_id) DO UPDATE
             SET areas = EXCLUDED.areas, granted_by = EXCLUDED.granted_by,
                 updated_at = now()`,
          [userId, [...areas], adminId],
        );
      }
      await this.audit(
        client,
        adminId,
        areas.length ? 'SET_PANEL_ACCESS' : 'REVOKE_PANEL_ACCESS',
        'USER',
        userId,
        reason,
      );
    });
  }

  recordUserAction(
    adminId: string,
    userId: string,
    action: string,
    reason: string,
  ): Promise<void> {
    return this.run(adminId, (client) =>
      this.audit(client, adminId, action, 'USER', userId, reason),
    );
  }

  recordPaymentsAction(
    adminId: string,
    action: string,
    targetId: string,
    reason: string,
  ): Promise<void> {
    return this.run(adminId, (client) =>
      this.audit(client, adminId, action, 'PAYMENTS', targetId, reason),
    );
  }

  private async revokeSessions(
    client: RawSqlClient,
    userId: string,
  ): Promise<number> {
    const result = await client.query(
      `UPDATE identity.auth_sessions SET revoked_at = now()
        WHERE user_id = $1 AND revoked_at IS NULL RETURNING id`,
      [userId],
    );
    return result.rows.length;
  }

  private async audit(
    client: RawSqlClient,
    adminId: string,
    action: string,
    targetType:
      | 'USER'
      | 'MESSAGE_REPORT'
      | 'FEEDBACK'
      | 'CLOSED_BETA'
      | 'EMAIL'
      | 'PAYMENTS',
    targetId: string,
    reason: string | null,
  ): Promise<void> {
    await client.query(
      `INSERT INTO platform.admin_actions (admin_id, action, target_type, target_id, reason)
       VALUES ($1, $2, $3, $4, $5)`,
      [adminId, action, targetType, targetId, reason],
    );
  }

  private async actions(
    client: RawSqlClient,
    where: string,
    bind: unknown[],
    limit: number,
  ): Promise<AdminActionRow[]> {
    const rows = await client.query<Row>(
      `SELECT a.id, a.action, a.target_type, a.target_id, a.reason, a.created_at, p.display_name AS admin_name
         FROM platform.admin_actions a
         LEFT JOIN identity.student_profiles p ON p.user_id = a.admin_id
         ${where}
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT ${Math.max(1, Math.min(200, Math.floor(limit)))}`,
      bind,
    );
    return rows.rows.map((r) => ({
      id: String(r.id),
      adminName: (r.admin_name as string | null) ?? null,
      action: String(r.action),
      targetType: String(r.target_type),
      targetId: String(r.target_id),
      reason: (r.reason as string | null) ?? null,
      createdAt: iso(r.created_at),
    }));
  }
}
