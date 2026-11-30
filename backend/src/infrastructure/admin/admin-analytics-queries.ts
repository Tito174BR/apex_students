import type { AnalyticsKind } from '../../core/admin/analytics.js';
import type { AnalyticsRaw } from '../../core/ports/admin-analytics-repository.js';
import type { RawSqlClient } from '../../platform/database/rls-database-context.js';

type Row = Record<string, unknown>;

const SP = `'America/Sao_Paulo'`;
const day = (column: string) => `(${column} AT TIME ZONE ${SP})::date::text`;
// Uma folga de um dia: o corte exato por data de São Paulo é feito ao preencher a série.
const SINCE = (column: string) => `${column} >= now() - $1 * interval '1 day'`;

export const CATEGORY_LABELS: Record<string, string> = {
  conta: 'Conta e acesso',
  pagamento: 'Pagamento',
  bug: 'Algo não funciona',
  denuncia: 'Denúncia',
  lgpd: 'Dados (LGPD)',
  outro: 'Outro',
  sugestao: 'Sugestão',
  elogio: 'Elogio',
};

export const ACTION_LABELS: Record<string, string> = {
  SUSPEND_USER: 'Suspendeu conta',
  REACTIVATE_USER: 'Reativou conta',
  REVOKE_USER_SESSIONS: 'Derrubou as sessões',
  RESET_USER_MFA: 'Zerou o segundo fator',
  DISMISS_REPORT: 'Arquivou denúncia',
  RESOLVE_REPORT: 'Resolveu denúncia',
  SET_FEEDBACK_STATUS: 'Mudou situação do feedback',
  PROMOTE_ADMIN: 'Promoveu a admin',
  DEMOTE_ADMIN: 'Removeu de admin',
  TICKET_REPLY: 'Respondeu ticket',
  TICKET_OPEN: 'Reabriu ticket',
  TICKET_WAITING_USER: 'Ticket aguardando a pessoa',
  TICKET_RESOLVED: 'Resolveu ticket',
  BILLING_RECONCILE: 'Reconsultou pagamento',
  BILLING_CANCEL: 'Cancelou assinatura',
  BILLING_REMIND: 'Lembrou pagamento',
  APPROVE_CONTENT_IMPORT: 'Aprovou material enviado',
  REJECT_CONTENT_IMPORT: 'Não aprovou material enviado',
};

const OPERATION_LABELS: Record<string, string> = {
  'tutor.chat': 'Chat do tutor',
  'tutor.compact': 'Resumo de conversa do tutor',
  'tutor.attachment': 'Leitura de foto anexada ao tutor',
  'learning.assist': 'Apoio da página Aprender',
  'learning.diagnostic': 'Diagnóstico por assunto',
  'learning.plan': 'Ordem dos assuntos pessoais',
};

const labels = (map: Record<string, string>) => map;
const STATUS_LABELS = {
  user: labels({
    ACTIVE: 'Ativas',
    PENDING: 'Pendentes',
    SUSPENDED: 'Suspensas',
  }),
  ticket: labels({
    OPEN: 'Abertos',
    WAITING_USER: 'Aguardando a pessoa',
    RESOLVED: 'Resolvidos',
  }),
  feedback: labels({ NEW: 'Novos', READ: 'Lidos', RESOLVED: 'Resolvidos' }),
  safety: labels({
    SEXUAL_BLOCKED: 'Conteúdo sexual',
    CONTACT_EXCHANGE: 'Troca de contato',
    REPORTED_BY_OTHER: 'Denunciada por outra pessoa',
  }),
  target: labels({
    USER: 'Contas',
    MESSAGE_REPORT: 'Denúncias',
    FEEDBACK: 'Feedback',
    SUPPORT_TICKET: 'Suporte',
  }),
  plan: labels({ free: 'Gratuito', pro: 'Pro', apex: 'Apex' }),
  subscription: labels({
    CREATING: 'Criando',
    UNCERTAIN: 'Sem confirmação',
    AWAITING_PAYMENT: 'Aguardando pagamento',
    ACTIVE: 'Ativas',
    PAST_DUE: 'Em atraso',
    CANCEL_PENDING: 'Cancelando',
    CANCELED: 'Canceladas',
    FAILED: 'Falharam',
  }),
  topic: labels({
    NOT_STARTED: 'Não iniciados',
    LEARNING: 'Aprendendo',
    REVIEWING: 'Revisando',
    MASTERED: 'Dominados',
  }),
  materialImport: labels({
    RECEBIDA: 'Recebidos',
    LIDA: 'Lidos',
    ANALISADA: 'Analisados',
    FALHOU: 'Falharam',
    APLICADA: 'Aplicados',
  }),
  index: labels({
    PENDING: 'Na fila',
    INDEXING: 'Indexando',
    READY: 'Indexados',
    FAILED: 'Com falha',
  }),
  review: labels({
    REVIEW: 'Em revisão',
    APPROVED: 'Aprovadas',
    REJECTED: 'Rejeitadas',
    ARCHIVED: 'Arquivadas',
  }),
  goal: labels({
    enem: 'ENEM',
    vestibular: 'Vestibular',
    concurso: 'Concurso',
    'faculdade-pos': 'Faculdade e pós',
    tecnico: 'Técnico',
    reforco: 'Reforço',
    livre: 'Livre',
  }),
};

// Progresso por matéria: acumulado de learning.topic_progress (não tem data por resposta).
const BY_SUBJECT = `FROM learning.topic_progress p
            JOIN catalog.topics t ON t.id = p.topic_id
            JOIN catalog.subjects s ON s.id = t.subject_id`;

type Unit = 'count' | 'tokens' | 'percent' | 'hours';

interface DailyDef {
  shape: 'daily';
  name: string;
  unit?: Unit;
  sql: string;
}
interface HourlyDef {
  shape: 'hourly';
  name: string;
  sql: string;
}
interface CategoryDef {
  shape: 'categories';
  name: string;
  unit?: Unit;
  sql: string;
  labels?: Record<string, string>;
  /** Sem o parâmetro do período (análises "de agora"). */
  noPeriod?: boolean;
}

type Def = DailyDef | HourlyDef | CategoryDef;

const count = (table: string, column: string, where = '') =>
  `SELECT ${day(column)} AS day, count(*) AS value FROM ${table}
    WHERE ${SINCE(column)} ${where} GROUP BY 1`;

const FIRST_REPLY = `JOIN LATERAL (SELECT min(m.created_at) AS first_reply
                                       FROM platform.support_messages m
                                      WHERE m.ticket_id = t.id AND m.author = 'ADMIN') r
                       ON r.first_reply IS NOT NULL`;

const DEFS: Record<Exclude<AnalyticsKind, `perf-${string}`>, Def> = {
  signups: {
    shape: 'daily',
    name: 'Novas contas',
    sql: count('identity.users', 'created_at', 'AND deleted_at IS NULL'),
  },
  logins: {
    shape: 'daily',
    name: 'Pessoas que entraram',
    sql: `SELECT ${day('created_at')} AS day, count(DISTINCT user_id) AS value
            FROM identity.auth_sessions WHERE ${SINCE('created_at')} GROUP BY 1`,
  },
  'ai-tokens': {
    shape: 'daily',
    name: 'Tokens',
    unit: 'tokens',
    sql: `SELECT ${day('created_at')} AS day,
                 COALESCE(sum(prompt_tokens + completion_tokens), 0) AS value
            FROM ai.usage_events WHERE success AND ${SINCE('created_at')} GROUP BY 1`,
  },
  'ai-operations': {
    shape: 'categories',
    name: 'Tokens',
    unit: 'tokens',
    labels: OPERATION_LABELS,
    sql: `SELECT operation AS label, COALESCE(sum(prompt_tokens + completion_tokens), 0) AS value
            FROM ai.usage_events WHERE success AND ${SINCE('created_at')}
           GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
  },
  'activity-hours': {
    shape: 'hourly',
    name: 'Entradas',
    sql: `SELECT extract(hour FROM created_at AT TIME ZONE ${SP})::int AS hour, count(*) AS value
            FROM identity.auth_sessions WHERE ${SINCE('created_at')} GROUP BY 1`,
  },
  devices: {
    shape: 'categories',
    name: 'Entradas',
    sql: `SELECT CASE WHEN user_agent IS NULL OR user_agent = '' THEN 'Desconhecido'
                      WHEN user_agent ~* 'ipad|tablet' THEN 'Tablet'
                      WHEN user_agent ~* 'mobi|android|iphone' THEN 'Celular'
                      ELSE 'Computador' END AS label,
                 count(*) AS value
            FROM identity.auth_sessions WHERE ${SINCE('created_at')}
           GROUP BY 1 ORDER BY 2 DESC`,
  },
  'feature-usage': {
    shape: 'categories',
    name: 'Usos',
    sql: `SELECT label, value FROM (
            SELECT 'Mensagens ao tutor' AS label, count(*) AS value FROM ai.usage_events
             WHERE success AND operation = 'tutor.chat' AND ${SINCE('created_at')}
            UNION ALL SELECT 'Questões e diagnósticos', count(*) FROM ai.usage_events
             WHERE success AND operation <> 'tutor.chat' AND ${SINCE('created_at')}
            UNION ALL SELECT 'Flashcards criados', count(*) FROM learning.flashcards
             WHERE ${SINCE('created_at')}
            UNION ALL SELECT 'Sessões de estudo', count(*) FROM learning.study_sessions
             WHERE ${SINCE('started_at')}
            UNION ALL SELECT 'Publicações no social', count(*) FROM social.posts
             WHERE ${SINCE('created_at')}
          ) x ORDER BY value DESC`,
  },
  funnel: {
    shape: 'categories',
    name: 'Pessoas',
    sql: `WITH c AS (SELECT id, email_verified_at FROM identity.users
                      WHERE deleted_at IS NULL AND ${SINCE('created_at')})
          SELECT label, value FROM (
            SELECT 1 AS ord, 'Cadastros' AS label, count(*) AS value FROM c
            UNION ALL SELECT 2, 'E-mail confirmado', count(*) FROM c WHERE email_verified_at IS NOT NULL
            UNION ALL SELECT 3, 'Usaram o tutor', count(*) FROM c
              WHERE EXISTS (SELECT 1 FROM ai.usage_events e WHERE e.student_id = c.id AND e.success)
            UNION ALL SELECT 4, 'Criaram flashcards', count(*) FROM c
              WHERE EXISTS (SELECT 1 FROM learning.flashcards f WHERE f.user_id = c.id)
            UNION ALL SELECT 5, 'Iniciaram estudo', count(*) FROM c
              WHERE EXISTS (SELECT 1 FROM learning.study_sessions s WHERE s.student_id = c.id)
          ) x ORDER BY ord`,
  },
  plans: {
    shape: 'categories',
    name: 'Contas',
    noPeriod: true,
    labels: STATUS_LABELS.plan,
    sql: `SELECT COALESCE(b.plan::text, u.plan::text) AS label, count(*) AS value
            FROM identity.users u
            LEFT JOIN identity.beta_enrollments b ON b.user_id = u.id AND b.expires_at > now()
           WHERE u.deleted_at IS NULL GROUP BY 1 ORDER BY 1`,
  },
  'user-status': {
    shape: 'categories',
    name: 'Contas',
    noPeriod: true,
    labels: STATUS_LABELS.user,
    sql: `SELECT status::text AS label, count(*) AS value FROM identity.users
           WHERE deleted_at IS NULL GROUP BY 1 ORDER BY 2 DESC`,
  },
  'age-groups': {
    shape: 'categories',
    name: 'Contas',
    noPeriod: true,
    sql: `SELECT label, value FROM (
            SELECT CASE WHEN p.birth_date IS NULL THEN 6
                        WHEN age < 13 THEN 1 WHEN age < 18 THEN 2 WHEN age < 25 THEN 3
                        WHEN age < 35 THEN 4 ELSE 5 END AS ord,
                   CASE WHEN p.birth_date IS NULL THEN 'Sem data'
                        WHEN age < 13 THEN 'Menos de 13' WHEN age < 18 THEN '13 a 17'
                        WHEN age < 25 THEN '18 a 24' WHEN age < 35 THEN '25 a 34'
                        ELSE '35 ou mais' END AS label,
                   count(*) AS value
              FROM identity.student_profiles p
              JOIN identity.users u ON u.id = p.user_id AND u.deleted_at IS NULL
              CROSS JOIN LATERAL (SELECT date_part('year', age(p.birth_date)) AS age) a
             GROUP BY 1, 2
          ) x ORDER BY ord`,
  },
  retention: {
    shape: 'categories',
    name: 'Voltaram',
    unit: 'percent',
    noPeriod: true,
    sql: `SELECT n.label,
                 COALESCE(round(100.0 * count(*) FILTER (WHERE EXISTS (
                   SELECT 1 FROM identity.auth_sessions s
                    WHERE s.user_id = u.id
                      AND s.created_at >= u.created_at + n.days * interval '1 day')) / NULLIF(count(*), 0)), 0) AS value
            FROM (VALUES ('Dia 1', 1), ('Dia 7', 7), ('Dia 30', 30)) AS n(label, days)
            JOIN identity.users u ON u.deleted_at IS NULL
                                 AND u.created_at <= now() - n.days * interval '1 day'
           GROUP BY n.label, n.days ORDER BY n.days`,
  },
  'email-verified': {
    shape: 'categories',
    name: 'Confirmados',
    unit: 'percent',
    noPeriod: true,
    sql: `SELECT 'E-mail confirmado' AS label,
                 CASE WHEN count(*) = 0 THEN 0
                      ELSE round(100.0 * count(*) FILTER (WHERE email_verified_at IS NOT NULL) / count(*)) END AS value
            FROM identity.users WHERE deleted_at IS NULL`,
  },
  'tickets-daily': {
    shape: 'daily',
    name: 'Tickets abertos',
    sql: count('platform.support_tickets', 'created_at'),
  },
  'ticket-categories': {
    shape: 'categories',
    name: 'Tickets',
    labels: CATEGORY_LABELS,
    sql: `SELECT category AS label, count(*) AS value FROM platform.support_tickets
           WHERE ${SINCE('created_at')} GROUP BY 1 ORDER BY 2 DESC`,
  },
  'ticket-status': {
    shape: 'categories',
    name: 'Tickets',
    labels: STATUS_LABELS.ticket,
    sql: `SELECT status AS label, count(*) AS value FROM platform.support_tickets
           WHERE ${SINCE('created_at')} GROUP BY 1 ORDER BY 2 DESC`,
  },
  'first-response-daily': {
    shape: 'daily',
    name: 'Horas até a primeira resposta',
    unit: 'hours',
    sql: `SELECT ${day('t.created_at')} AS day,
                 round(avg(extract(epoch FROM (r.first_reply - t.created_at)) / 3600)::numeric, 1) AS value
            FROM platform.support_tickets t ${FIRST_REPLY}
           WHERE ${SINCE('t.created_at')} GROUP BY 1`,
  },
  'reports-daily': {
    shape: 'daily',
    name: 'Denúncias',
    sql: count('social.message_reports', 'created_at'),
  },
  'report-outcomes': {
    shape: 'categories',
    name: 'Denúncias',
    sql: `SELECT CASE WHEN resolved_at IS NULL THEN 'Pendentes'
                      WHEN resolution = 'DISMISSED' THEN 'Arquivadas'
                      ELSE 'Autor suspenso' END AS label, count(*) AS value
            FROM social.message_reports WHERE ${SINCE('created_at')} GROUP BY 1 ORDER BY 2 DESC`,
  },
  'safety-kinds': {
    shape: 'categories',
    name: 'Ocorrências',
    labels: STATUS_LABELS.safety,
    sql: `SELECT kind AS label, count(*) AS value FROM social.message_safety_events
           WHERE ${SINCE('created_at')} GROUP BY 1 ORDER BY 2 DESC`,
  },
  'safety-daily': {
    shape: 'daily',
    name: 'Ocorrências',
    sql: count('social.message_safety_events', 'created_at'),
  },
  'feedback-daily': {
    shape: 'daily',
    name: 'Feedbacks',
    sql: count('platform.feedback', 'created_at'),
  },
  'feedback-categories': {
    shape: 'categories',
    name: 'Feedbacks',
    labels: CATEGORY_LABELS,
    sql: `SELECT category AS label, count(*) AS value FROM platform.feedback
           WHERE ${SINCE('created_at')} GROUP BY 1 ORDER BY 2 DESC`,
  },
  'feedback-status': {
    shape: 'categories',
    name: 'Feedbacks',
    labels: STATUS_LABELS.feedback,
    sql: `SELECT status AS label, count(*) AS value FROM platform.feedback
           WHERE ${SINCE('created_at')} GROUP BY 1 ORDER BY 2 DESC`,
  },
  'feedback-pages': {
    shape: 'categories',
    name: 'Feedbacks',
    sql: `SELECT COALESCE(page, '(sem tela)') AS label, count(*) AS value FROM platform.feedback
           WHERE ${SINCE('created_at')} GROUP BY 1 ORDER BY 2 DESC LIMIT 8`,
  },
  'study-sessions-daily': {
    shape: 'daily',
    name: 'Sessões de estudo',
    sql: count('learning.study_sessions', 'started_at'),
  },
  'subject-accuracy': {
    shape: 'categories',
    name: 'Acerto',
    unit: 'percent',
    noPeriod: true,
    sql: `SELECT s.name AS label,
                 round(100.0 * sum(p.correct_questions) / sum(p.total_questions)) AS value
            ${BY_SUBJECT}
           GROUP BY s.name HAVING sum(p.total_questions) > 0
           ORDER BY sum(p.total_questions) DESC LIMIT 10`,
  },
  'subject-study-time': {
    shape: 'categories',
    name: 'Horas',
    unit: 'hours',
    noPeriod: true,
    sql: `SELECT s.name AS label, round(sum(p.total_minutes) / 60, 1) AS value
            ${BY_SUBJECT}
           GROUP BY s.name HAVING sum(p.total_minutes) > 0
           ORDER BY 2 DESC LIMIT 10`,
  },
  'topic-status': {
    shape: 'categories',
    name: 'Assuntos',
    noPeriod: true,
    labels: STATUS_LABELS.topic,
    sql: `SELECT status AS label, count(*) AS value FROM learning.topic_progress
           GROUP BY 1 ORDER BY 2 DESC`,
  },
  'flashcard-boxes': {
    shape: 'categories',
    name: 'Flashcards',
    noPeriod: true,
    sql: `SELECT 'Caixa ' || (box + 1) AS label, count(*) AS value FROM learning.flashcards
           GROUP BY box ORDER BY box`,
  },
  'material-imports-daily': {
    shape: 'daily',
    name: 'Materiais enviados',
    sql: count('learning.content_imports', 'created_at'),
  },
  'material-import-status': {
    shape: 'categories',
    name: 'Materiais',
    labels: STATUS_LABELS.materialImport,
    sql: `SELECT status AS label, count(*) AS value FROM learning.content_imports
           WHERE ${SINCE('created_at')} GROUP BY 1 ORDER BY 2 DESC`,
  },
  'document-index-status': {
    shape: 'categories',
    name: 'Documentos',
    noPeriod: true,
    labels: STATUS_LABELS.index,
    sql: `SELECT index_status::text AS label, count(*) AS value FROM agent.documents
           WHERE deleted_at IS NULL AND index_status <> 'DELETED' GROUP BY 1 ORDER BY 2 DESC`,
  },
  'catalog-curation': {
    shape: 'categories',
    name: 'Propostas',
    noPeriod: true,
    labels: STATUS_LABELS.review,
    sql: `SELECT status::text AS label, count(*) AS value FROM content.catalog_imports
           GROUP BY 1 ORDER BY 2 DESC`,
  },
  'catalog-programs': {
    shape: 'categories',
    name: 'Programas',
    noPeriod: true,
    labels: STATUS_LABELS.goal,
    sql: `SELECT goal AS label, count(*) AS value FROM catalog.programs
           WHERE active GROUP BY 1 ORDER BY 2 DESC`,
  },
  'tutor-daily': {
    shape: 'daily',
    name: 'Perguntas ao tutor',
    sql: count(
      'ai.usage_events',
      'created_at',
      `AND success AND operation = 'tutor.chat'`,
    ),
  },
  'ai-errors': {
    shape: 'categories',
    name: 'Falhas',
    sql: `SELECT COALESCE(error_code, 'SEM_CODIGO') AS label, count(*) AS value FROM ai.usage_events
           WHERE NOT success AND error_code IS DISTINCT FROM 'RESERVATION_PENDING'
             AND ${SINCE('created_at')} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
  },
  'subscriptions-daily': {
    shape: 'daily',
    name: 'Assinaturas iniciadas',
    sql: count('billing.subscriptions', 'created_at'),
  },
  // Sem data própria de cancelamento: a última atualização de uma assinatura cancelada.
  'cancellations-daily': {
    shape: 'daily',
    name: 'Cancelamentos',
    sql: count(
      'billing.subscriptions',
      'updated_at',
      `AND status = 'CANCELED'`,
    ),
  },
  'subscription-status': {
    shape: 'categories',
    name: 'Assinaturas',
    noPeriod: true,
    labels: STATUS_LABELS.subscription,
    sql: `SELECT status AS label, count(*) AS value FROM billing.subscriptions
           GROUP BY 1 ORDER BY 2 DESC`,
  },
  'subscription-plans': {
    shape: 'categories',
    name: 'Com acesso pago',
    noPeriod: true,
    labels: STATUS_LABELS.plan,
    sql: `SELECT plan AS label, count(*) AS value FROM billing.subscriptions
           WHERE paid_until > (now() AT TIME ZONE ${SP})::date GROUP BY 1 ORDER BY 2 DESC`,
  },
  'actions-daily': {
    shape: 'daily',
    name: 'Ações',
    sql: count('platform.admin_actions', 'created_at'),
  },
  'actions-by-type': {
    shape: 'categories',
    name: 'Ações',
    labels: ACTION_LABELS,
    sql: `SELECT action AS label, count(*) AS value FROM platform.admin_actions
           WHERE ${SINCE('created_at')} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
  },
  'actions-by-admin': {
    shape: 'categories',
    name: 'Ações',
    sql: `SELECT COALESCE(p.display_name, 'Script ou conta removida') AS label, count(*) AS value
            FROM platform.admin_actions a
            LEFT JOIN identity.student_profiles p ON p.user_id = a.admin_id
           WHERE ${SINCE('a.created_at')} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
  },
  'actions-by-target': {
    shape: 'categories',
    name: 'Ações',
    labels: STATUS_LABELS.target,
    sql: `SELECT target_type AS label, count(*) AS value FROM platform.admin_actions
           WHERE ${SINCE('created_at')} GROUP BY 1 ORDER BY 2 DESC`,
  },
};

export async function queryAnalytics(
  client: RawSqlClient,
  kind: Exclude<AnalyticsKind, `perf-${string}`>,
  days: number,
): Promise<AnalyticsRaw> {
  const def = DEFS[kind];
  const result = await client.query<Row>(
    def.sql,
    def.shape === 'categories' && def.noPeriod ? [] : [days + 1],
  );
  const unit = ('unit' in def && def.unit) || 'count';
  if (def.shape === 'daily') {
    return {
      shape: 'daily',
      unit,
      name: def.name,
      rows: result.rows.map((r) => ({
        day: String(r.day),
        value: Number(r.value),
      })),
    };
  }
  if (def.shape === 'hourly') {
    return {
      shape: 'hourly',
      unit,
      name: def.name,
      rows: result.rows.map((r) => ({
        hour: Number(r.hour),
        value: Number(r.value),
      })),
    };
  }
  return {
    shape: 'categories',
    unit,
    name: def.name,
    rows: result.rows.map((r) => ({
      label: def.labels?.[String(r.label)] ?? String(r.label),
      value: Number(r.value),
    })),
  };
}
