import type { DashboardScope } from '../../core/admin/analytics.js';
import type { Facts } from '../../core/admin/kpis.js';
import type { RawSqlClient } from '../../platform/database/rls-database-context.js';

const SP = `'America/Sao_Paulo'`;
const TODAY = `(date_trunc('day', now() AT TIME ZONE ${SP}) AT TIME ZONE ${SP})`;
const LOCAL_TODAY = `(now() AT TIME ZONE ${SP})::date`;
const D = (n: number) => `now() - interval '${n} days'`;

/** Cada painel consulta só os números de que precisa, numa ida ao banco. */
const FACT_QUERIES: Record<Exclude<DashboardScope, never>, string> = {
  general: `SELECT
    (SELECT count(DISTINCT user_id) FROM identity.auth_sessions WHERE created_at >= ${TODAY}) AS "dau",
    (SELECT count(DISTINCT user_id) FROM identity.auth_sessions WHERE created_at >= ${D(7)}) AS "wau",
    (SELECT count(DISTINCT user_id) FROM identity.auth_sessions WHERE created_at >= ${D(30)}) AS "mau",
    (SELECT CASE WHEN count(*) = 0 THEN 0 ELSE round(100.0 * count(*) FILTER (WHERE
        EXISTS (SELECT 1 FROM ai.usage_events e WHERE e.student_id = u.id AND e.success)
        OR EXISTS (SELECT 1 FROM learning.flashcards f WHERE f.user_id = u.id)) / count(*)) END
       FROM identity.users u WHERE u.deleted_at IS NULL AND u.created_at >= ${D(30)}) AS "activationPct"`,

  users: `SELECT
    (SELECT count(*) FROM identity.users WHERE deleted_at IS NULL) AS "total",
    (SELECT count(*) FROM identity.users WHERE deleted_at IS NULL AND created_at >= ${D(7)}) AS "new7",
    (SELECT count(*) FROM identity.users WHERE deleted_at IS NULL AND created_at >= ${D(30)}) AS "new30",
    (SELECT count(DISTINCT user_id) FROM identity.auth_sessions WHERE created_at >= ${D(7)}) AS "active7",
    (SELECT count(*) FROM identity.users WHERE deleted_at IS NULL AND (status = 'PENDING' OR email_verified_at IS NULL)) AS "pendingEmail",
    (SELECT count(*) FROM identity.users WHERE deleted_at IS NULL AND status = 'SUSPENDED') AS "suspended",
    (SELECT count(*) FROM identity.student_profiles p JOIN identity.users u ON u.id = p.user_id
      WHERE u.deleted_at IS NULL AND p.birth_date > (now() - interval '18 years')::date) AS "minors",
    (SELECT count(DISTINCT user_id) FROM social.message_safety_events WHERE created_at >= ${D(30)}) AS "atRisk",
    (SELECT count(*) FROM identity.beta_enrollments WHERE expires_at > now()) AS "betaActive",
    (SELECT count(*) FROM identity.beta_enrollments) AS "betaEnrolled"`,

  support: `SELECT
    (SELECT count(*) FROM platform.support_tickets WHERE status <> 'RESOLVED') AS "open",
    (SELECT count(*) FROM platform.support_tickets WHERE status <> 'RESOLVED' AND due_at < now()) AS "overdue",
    (SELECT count(*) FROM platform.support_tickets WHERE status = 'WAITING_USER') AS "waiting",
    (SELECT count(*) FROM platform.support_tickets WHERE status <> 'RESOLVED' AND category = 'lgpd') AS "lgpdOpen",
    (SELECT COALESCE(round(avg(extract(epoch FROM (r.first_reply - t.created_at)) / 3600)::numeric, 1), 0)
       FROM platform.support_tickets t
       JOIN LATERAL (SELECT min(m.created_at) AS first_reply FROM platform.support_messages m
                      WHERE m.ticket_id = t.id AND m.author = 'ADMIN') r ON r.first_reply IS NOT NULL
      WHERE t.created_at >= ${D(30)}) AS "firstResponseHours",
    (SELECT COALESCE(round(avg(extract(epoch FROM (resolved_at - created_at)) / 3600)::numeric, 1), 0)
       FROM platform.support_tickets WHERE resolved_at >= ${D(30)}) AS "resolutionHours",
    (SELECT count(*) FROM platform.support_tickets WHERE resolved_at >= ${D(30)}) AS "resolved30",
    (SELECT count(*) FROM platform.support_tickets WHERE created_at >= ${D(7)}) AS "new7"`,

  reports: `SELECT
    (SELECT count(*) FROM social.message_reports WHERE resolved_at IS NULL) AS "open",
    (SELECT count(*) FROM social.message_reports WHERE resolved_at >= ${D(30)}) AS "resolved30",
    (SELECT count(*) FROM social.message_reports WHERE resolution = 'AUTHOR_SUSPENDED' AND resolved_at >= ${D(30)}) AS "suspended30",
    (SELECT COALESCE(round(avg(extract(epoch FROM (resolved_at - created_at)) / 3600)::numeric, 1), 0)
       FROM social.message_reports WHERE resolved_at >= ${D(30)}) AS "resolutionHours",
    (SELECT count(DISTINCT user_id) FROM social.message_safety_events WHERE created_at >= ${D(30)}) AS "atRisk",
    (SELECT count(*) FROM social.message_safety_events WHERE kind = 'CONTACT_EXCHANGE' AND created_at >= ${D(30)}) AS "contact30",
    (SELECT count(*) FROM social.message_safety_events WHERE kind = 'SEXUAL_BLOCKED' AND created_at >= ${D(30)}) AS "sexual30",
    (SELECT count(*) FROM (SELECT m.sender_id FROM social.message_reports r
        JOIN social.messages m ON m.id = r.message_id GROUP BY m.sender_id HAVING count(*) >= 2) x) AS "repeatAuthors"`,

  feedback: `SELECT
    (SELECT count(*) FROM platform.feedback WHERE status = 'NEW') AS "new",
    (SELECT count(*) FROM platform.feedback WHERE status = 'READ') AS "read",
    (SELECT count(*) FROM platform.feedback WHERE category = 'bug' AND status <> 'RESOLVED') AS "bugsOpen",
    (SELECT count(*) FROM platform.feedback WHERE created_at >= ${D(30)}) AS "total30",
    (SELECT count(*) FROM platform.feedback WHERE category = 'sugestao' AND created_at >= ${D(30)}) AS "suggestions30",
    (SELECT CASE WHEN count(*) = 0 THEN 0
        ELSE round(100.0 * count(*) FILTER (WHERE category = 'elogio') / count(*)) END
       FROM platform.feedback WHERE created_at >= ${D(30)}) AS "praisePct"`,

  audit: `SELECT
    (SELECT count(*) FROM platform.admin_actions WHERE created_at >= now() - interval '24 hours') AS "actions24h",
    (SELECT count(*) FROM platform.admin_actions WHERE created_at >= ${D(7)}) AS "actions7d",
    (SELECT count(DISTINCT admin_id) FROM platform.admin_actions WHERE created_at >= ${D(7)}) AS "admins7d",
    (SELECT count(*) FROM platform.admin_actions WHERE action = 'SUSPEND_USER' AND created_at >= ${D(30)}) AS "suspensions30",
    (SELECT count(*) FROM platform.admin_actions WHERE action = 'TICKET_RESOLVED' AND created_at >= ${D(30)}) AS "ticketsResolved30",
    (SELECT COALESCE(round((extract(epoch FROM (now() - max(created_at))) / 3600)::numeric, 1), 0)
       FROM platform.admin_actions) AS "lastActionHours"`,

  learning: `SELECT
    (SELECT count(DISTINCT student_id) FROM learning.study_sessions WHERE started_at >= ${D(30)}) AS "students30",
    (SELECT count(*) FROM learning.study_sessions WHERE started_at >= ${D(30)}) AS "sessions30",
    (SELECT COALESCE(sum(extract(epoch FROM (last_activity_at - started_at))) / 3600, 0)
       FROM learning.study_sessions WHERE started_at >= ${D(30)}) AS "studyHours30",
    (SELECT count(*) FROM learning.attempts WHERE correct IS NOT NULL AND created_at >= ${D(30)}) AS "answers30",
    (SELECT count(*) FROM learning.attempts WHERE correct AND created_at >= ${D(30)}) AS "correct30",
    (SELECT count(*) FROM learning.flashcards WHERE last_reviewed_at >= ${D(7)}) AS "reviewed7",
    (SELECT count(*) FROM learning.flashcards WHERE due_at <= now()) AS "flashcardsDue",
    (SELECT count(*) FROM learning.content_imports WHERE created_at >= ${D(30)}) AS "imports30",
    (SELECT count(*) FROM learning.content_imports WHERE status = 'FALHOU' AND created_at >= ${D(30)}) AS "importsFailed30",
    (SELECT count(*) FROM agent.documents WHERE deleted_at IS NULL AND index_status = 'READY') AS "docsReady",
    (SELECT count(*) FROM agent.documents WHERE deleted_at IS NULL AND index_status IN ('PENDING', 'INDEXING')) AS "docsPending",
    (SELECT count(*) FROM agent.documents WHERE deleted_at IS NULL AND index_status = 'FAILED') AS "docsFailed",
    (SELECT count(*) FROM catalog.programs WHERE active) AS "programs",
    (SELECT count(*) FROM catalog.topics WHERE active) AS "topics",
    (SELECT count(*) FROM content.catalog_imports WHERE status = 'REVIEW') AS "catalogReview",
    (SELECT count(*) FROM content.knowledge_imports WHERE status = 'REVIEW') AS "knowledgeReview",
    (SELECT count(DISTINCT lower(trim(h))) FROM learning.content_imports, unnest(unmatched) h
      WHERE created_at >= ${D(30)}) AS "gaps30",
    (SELECT count(*) FROM ai.usage_events WHERE success AND operation = 'tutor.chat' AND created_at >= ${D(30)}) AS "tutor30",
    (SELECT count(DISTINCT student_id) FROM ai.usage_events
      WHERE success AND operation = 'tutor.chat' AND created_at >= ${D(30)}) AS "tutorStudents30",
    (SELECT count(*) FROM ai.usage_events
      WHERE NOT success AND error_code IS DISTINCT FROM 'RESERVATION_PENDING' AND created_at >= ${D(30)}) AS "aiFailures30",
    (SELECT CASE WHEN count(*) = 0 THEN 0
        ELSE round(100.0 * count(*) FILTER (WHERE NOT success) / count(*)) END
       FROM ai.usage_events
      WHERE error_code IS DISTINCT FROM 'RESERVATION_PENDING' AND created_at >= ${D(30)}) AS "aiFailurePct"`,

  // Espelho local (BR-SUBSCRIPTION-*): só estado e plano; valores ficam na Aurora Payments.
  billing: `SELECT
    count(*) FILTER (WHERE paid_until > ${LOCAL_TODAY}) AS "paying",
    count(*) FILTER (WHERE paid_until > ${LOCAL_TODAY} AND plan = 'pro') AS "payingPro",
    count(*) FILTER (WHERE paid_until > ${LOCAL_TODAY} AND plan = 'apex') AS "payingApex",
    count(*) FILTER (WHERE status = 'AWAITING_PAYMENT') AS "awaiting",
    count(*) FILTER (WHERE status = 'PAST_DUE') AS "pastDue",
    count(*) FILTER (WHERE status IN ('CREATING', 'UNCERTAIN')) AS "stuck",
    count(*) FILTER (WHERE created_at >= ${D(30)}) AS "new30",
    count(*) FILTER (WHERE status = 'CANCELED' AND updated_at >= ${D(30)}) AS "canceled30"
    FROM billing.subscriptions`,
};

export async function queryFacts(
  client: RawSqlClient,
  scope: DashboardScope,
): Promise<Facts> {
  const result = await client.query<Record<string, unknown>>(
    FACT_QUERIES[scope],
  );
  const row = result.rows[0] ?? {};
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key, Number(value ?? 0)]),
  );
}
