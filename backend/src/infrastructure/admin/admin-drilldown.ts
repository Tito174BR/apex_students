import type {
  DrilldownCell,
  DrilldownColumn,
  DrilldownData,
} from '../../core/ports/admin-analytics-repository.js';
import type { RawSqlClient } from '../../platform/database/rls-database-context.js';
import { ACTION_LABELS, CATEGORY_LABELS } from './admin-analytics-queries.js';

type Row = Record<string, unknown>;
const SP = `'America/Sao_Paulo'`;
const D = (n: number) => `now() - interval '${n} days'`;
const LIMIT = 10;

const col = (
  key: string,
  label: string,
  type: DrilldownColumn['type'] = 'text',
): DrilldownColumn => ({ key, label, type });

interface Def {
  title: string;
  columns: DrilldownColumn[];
  sql: string;
  /** Converte a linha do banco nas células da tabela. */
  cells: (row: Row) => Record<string, DrilldownCell>;
  to?: (row: Row) => string | null;
  moreTo: string | null;
  note?: string;
}

const text = (v: unknown): string | null => (v == null ? null : String(v));
const num = (v: unknown): number => Number(v ?? 0);
const date = (v: unknown): string | null =>
  v == null ? null : v instanceof Date ? v.toISOString() : String(v);
const excerpt = (v: unknown, n = 90): string => {
  const s = String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};

const PLAN = `COALESCE(b.plan::text, u.plan::text)`;
const USER_JOIN = `identity.users u
  JOIN identity.student_profiles p ON p.user_id = u.id
  LEFT JOIN identity.beta_enrollments b ON b.user_id = u.id AND b.expires_at > now()`;
const userTo = (r: Row) => `/usuarios/${String(r.id)}`;
const IMPORT_STATUS_LABEL: Record<string, string> = {
  RECEBIDA: 'Recebido',
  LIDA: 'Lido',
  ANALISADA: 'Analisado',
  APLICADA: 'Aplicado',
  FALHOU: 'Falhou',
};
const REVIEW_LABEL: Record<string, string> = {
  APPROVED: 'Aprovado',
  REJECTED: 'Não aprovado',
};
const PLAN_LABEL: Record<string, string> = {
  free: 'Gratuito',
  pro: 'Pro',
  apex: 'Apex',
};

const accountCols = [
  col('name', 'Nome'),
  col('email', 'E-mail'),
  col('plan', 'Plano', 'badge'),
  col('when', 'Desde', 'date'),
];
const accountCells = (r: Row) => ({
  name: text(r.display_name),
  email: text(r.email),
  plan: PLAN_LABEL[String(r.plan)] ?? text(r.plan),
  when: date(r.created_at),
});
const accounts = (
  title: string,
  where: string,
  order = 'u.created_at DESC',
  note?: string,
): Def => ({
  title,
  columns: accountCols,
  sql: `SELECT u.id, u.email, p.display_name, ${PLAN} AS plan, u.created_at
          FROM ${USER_JOIN} WHERE u.deleted_at IS NULL ${where}
         ORDER BY ${order} LIMIT ${LIMIT}`,
  cells: accountCells,
  to: userTo,
  moreTo: '/usuarios/lista',
  note,
});

const ticketCols = [
  col('subject', 'Assunto'),
  col('who', 'Quem'),
  col('category', 'Tipo', 'badge'),
  col('when', 'Aberto em', 'date'),
];
const tickets = (
  title: string,
  where: string,
  order = 't.created_at',
  extra?: Partial<Def>,
): Def => ({
  title,
  columns: ticketCols,
  sql: `SELECT t.id, t.subject, t.requester_name, t.category, t.created_at
          FROM platform.support_tickets t WHERE ${where} ORDER BY ${order} LIMIT ${LIMIT}`,
  cells: (r) => ({
    subject: text(r.subject),
    who: text(r.requester_name),
    category: CATEGORY_LABELS[String(r.category)] ?? text(r.category),
    when: date(r.created_at),
  }),
  to: (r) => `/suporte/${String(r.id)}`,
  moreTo: '/suporte/tickets',
  ...extra,
});

const reportCols = [
  col('author', 'Autor'),
  col('reason', 'Motivo'),
  col('body', 'Mensagem'),
  col('when', 'Denunciada em', 'date'),
];
const REPORT_FROM = `social.message_reports r
  JOIN social.messages m ON m.id = r.message_id
  JOIN social.profiles ap ON ap.user_id = m.sender_id`;
const reports = (
  title: string,
  where: string,
  order = 'r.created_at DESC',
): Def => ({
  title,
  columns: reportCols,
  sql: `SELECT ap.name AS author_name, r.reason, m.body, r.created_at
          FROM ${REPORT_FROM} WHERE ${where} ORDER BY ${order} LIMIT ${LIMIT}`,
  cells: (r) => ({
    author: text(r.author_name),
    reason: excerpt(r.reason, 60),
    body: excerpt(r.body),
    when: date(r.created_at),
  }),
  moreTo: '/denuncias/fila',
});

const eventsByUser = (title: string, where: string): Def => ({
  title,
  columns: [
    col('name', 'Nome'),
    col('events', 'Ocorrências', 'number'),
    col('last', 'Última', 'date'),
  ],
  sql: `SELECT p.user_id AS id, p.name, count(*) AS events, max(e.created_at) AS last
          FROM social.message_safety_events e JOIN social.profiles p ON p.user_id = e.user_id
         WHERE ${where} GROUP BY p.user_id, p.name ORDER BY events DESC, last DESC LIMIT ${LIMIT}`,
  cells: (r) => ({
    name: text(r.name),
    events: num(r.events),
    last: date(r.last),
  }),
  to: userTo,
  moreTo: '/denuncias/fila',
});

const feedbackCols = [
  col('category', 'Tipo', 'badge'),
  col('message', 'Mensagem'),
  col('who', 'Quem'),
  col('when', 'Enviado em', 'date'),
];
const feedback = (
  title: string,
  where: string,
  order = 'f.created_at DESC',
): Def => ({
  title,
  columns: feedbackCols,
  sql: `SELECT f.category, f.message, p.display_name, f.created_at
          FROM platform.feedback f JOIN identity.student_profiles p ON p.user_id = f.user_id
         WHERE ${where} ORDER BY ${order} LIMIT ${LIMIT}`,
  cells: (r) => ({
    category: CATEGORY_LABELS[String(r.category)] ?? text(r.category),
    message: excerpt(r.message),
    who: text(r.display_name),
    when: date(r.created_at),
  }),
  moreTo: '/feedback/caixa',
});

const actionCols = [
  col('admin', 'Quem'),
  col('action', 'Ação', 'badge'),
  col('target', 'Alvo'),
  col('when', 'Quando', 'date'),
];
const actions = (title: string, where: string): Def => ({
  title,
  columns: actionCols,
  sql: `SELECT COALESCE(p.display_name, 'Script') AS admin, a.action, a.target_type, a.target_id, a.created_at
          FROM platform.admin_actions a LEFT JOIN identity.student_profiles p ON p.user_id = a.admin_id
         WHERE ${where} ORDER BY a.created_at DESC LIMIT ${LIMIT}`,
  cells: (r) => ({
    admin: text(r.admin),
    action: ACTION_LABELS[String(r.action)] ?? text(r.action),
    target: `${text(r.target_type)} ${String(r.target_id).slice(0, 8)}`,
    when: date(r.created_at),
  }),
  moreTo: '/auditoria/registro',
});

const sessionsBy = (title: string, since: string): Def => ({
  title,
  columns: [
    col('name', 'Nome'),
    col('last', 'Última entrada', 'date'),
    col('times', 'Entradas', 'number'),
  ],
  sql: `SELECT u.id, p.display_name, max(s.created_at) AS last, count(*) AS times
          FROM identity.auth_sessions s JOIN identity.users u ON u.id = s.user_id
          JOIN identity.student_profiles p ON p.user_id = u.id
         WHERE u.deleted_at IS NULL AND s.created_at >= ${since}
         GROUP BY u.id, p.display_name ORDER BY last DESC LIMIT ${LIMIT}`,
  cells: (r) => ({
    name: text(r.display_name),
    last: date(r.last),
    times: num(r.times),
  }),
  to: userTo,
  moreTo: '/usuarios/lista',
});

// Sessões de estudo por aluno, no mesmo período do indicador (30 dias).
const studyBy = (title: string, order: string): Def => ({
  title,
  columns: [
    col('name', 'Aluno'),
    col('sessions', 'Sessões', 'number'),
    col('hours', 'Horas', 'hours'),
    col('last', 'Última atividade', 'date'),
  ],
  sql: `SELECT s.student_id AS id, p.display_name, count(*) AS sessions,
               round((sum(extract(epoch FROM (s.last_activity_at - s.started_at))) / 3600)::numeric, 1) AS hours,
               max(s.last_activity_at) AS last
          FROM learning.study_sessions s
          LEFT JOIN identity.student_profiles p ON p.user_id = s.student_id
         WHERE s.started_at >= ${D(30)}
         GROUP BY s.student_id, p.display_name ORDER BY ${order} LIMIT ${LIMIT}`,
  cells: (r) => ({
    name: text(r.display_name),
    sessions: num(r.sessions),
    hours: num(r.hours),
    last: date(r.last),
  }),
  to: userTo,
  moreTo: '/usuarios/lista',
});

const DOC_STATUS_LABEL: Record<string, string> = {
  READY: 'Indexado',
  PENDING: 'Na fila',
  INDEXING: 'Indexando',
  FAILED: 'Falhou',
};
const SUBSCRIPTION_STATUS_LABEL: Record<string, string> = {
  ACTIVE: 'Ativa',
  AWAITING_PAYMENT: 'Aguardando',
  PAST_DUE: 'Em atraso',
  CREATING: 'Criando',
  UNCERTAIN: 'Sem confirmação',
  CANCELED: 'Cancelada',
};
// Espelho local (BR-SUBSCRIPTION-*): só plano e estado; valores ficam na Aurora Payments.
const subscriptions = (title: string, where: string, order: string): Def => ({
  title,
  columns: [
    col('name', 'Aluno'),
    col('plan', 'Plano', 'badge'),
    col('status', 'Situação', 'badge'),
    col('until', 'Pago até', 'date'),
    col('when', 'Atualizada em', 'date'),
  ],
  sql: `SELECT s.user_id AS id, p.display_name, s.plan, s.status, s.paid_until, s.updated_at
          FROM billing.subscriptions s
          LEFT JOIN identity.student_profiles p ON p.user_id = s.user_id
         WHERE ${where} ORDER BY ${order} LIMIT ${LIMIT}`,
  cells: (r) => ({
    name: text(r.display_name),
    plan: PLAN_LABEL[String(r.plan)] ?? text(r.plan),
    status: SUBSCRIPTION_STATUS_LABEL[String(r.status)] ?? text(r.status),
    until: date(r.paid_until),
    when: date(r.updated_at),
  }),
  to: userTo,
  moreTo: '/financeiro',
});
const LOCAL_TODAY = `(now() AT TIME ZONE ${SP})::date`;

export const DRILLDOWNS: Record<string, Def> = {
  'general.database': {
    title: 'Maiores tabelas do banco',
    columns: [
      col('table', 'Tabela'),
      col('size', 'Tamanho'),
      col('rows', 'Linhas (estimativa)', 'number'),
    ],
    sql: `SELECT n.nspname || '.' || c.relname AS name,
                 pg_size_pretty(pg_total_relation_size(c.oid)) AS size,
                 GREATEST(c.reltuples, 0)::bigint AS rows
            FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE c.relkind = 'r'
             AND n.nspname IN ('identity','learning','social','ai','platform','billing','agent')
           ORDER BY pg_total_relation_size(c.oid) DESC LIMIT ${LIMIT}`,
    cells: (r) => ({
      table: text(r.name),
      size: text(r.size),
      rows: num(r.rows),
    }),
    moreTo: null,
  },
  'general.active-today': sessionsBy(
    'Quem entrou hoje',
    `(date_trunc('day', now() AT TIME ZONE ${SP}) AT TIME ZONE ${SP})`,
  ),
  'general.stickiness': {
    title: 'Ativos por período',
    columns: [
      col('period', 'Período'),
      col('people', 'Pessoas', 'number'),
      col('share', 'Das contas', 'percent'),
    ],
    sql: `WITH t AS (SELECT count(*) AS n FROM identity.users WHERE deleted_at IS NULL)
          SELECT label, people, CASE WHEN t.n = 0 THEN 0 ELSE round(100.0 * people / t.n) END AS share
            FROM t, LATERAL (VALUES
              ('Hoje', (SELECT count(DISTINCT user_id) FROM identity.auth_sessions WHERE created_at >= (date_trunc('day', now() AT TIME ZONE ${SP}) AT TIME ZONE ${SP}))),
              ('Últimos 7 dias', (SELECT count(DISTINCT user_id) FROM identity.auth_sessions WHERE created_at >= ${D(7)})),
              ('Últimos 30 dias', (SELECT count(DISTINCT user_id) FROM identity.auth_sessions WHERE created_at >= ${D(30)}))
            ) v(label, people)`,
    cells: (r) => ({
      period: text(r.label),
      people: num(r.people),
      share: num(r.share),
    }),
    moreTo: null,
    note: 'Conta pessoas diferentes que iniciaram sessão no período.',
  },
  'general.activation': {
    title: 'Contas novas (30 dias) por etapa',
    columns: [
      col('step', 'Etapa'),
      col('people', 'Pessoas', 'number'),
      col('share', 'Dos cadastros', 'percent'),
    ],
    sql: `WITH c AS (SELECT id, email_verified_at FROM identity.users WHERE deleted_at IS NULL AND created_at >= ${D(30)}),
               n AS (SELECT count(*) AS total FROM c)
          SELECT label, people, CASE WHEN n.total = 0 THEN 0 ELSE round(100.0 * people / n.total) END AS share
            FROM n, LATERAL (VALUES
              (1, 'Cadastros', (SELECT count(*) FROM c)),
              (2, 'E-mail confirmado', (SELECT count(*) FROM c WHERE email_verified_at IS NOT NULL)),
              (3, 'Usaram o tutor', (SELECT count(*) FROM c WHERE EXISTS (SELECT 1 FROM ai.usage_events e WHERE e.student_id = c.id AND e.success))),
              (4, 'Criaram flashcards', (SELECT count(*) FROM c WHERE EXISTS (SELECT 1 FROM learning.flashcards f WHERE f.user_id = c.id)))
            ) v(ord, label, people) ORDER BY ord`,
    cells: (r) => ({
      step: text(r.label),
      people: num(r.people),
      share: num(r.share),
    }),
    moreTo: null,
  },

  'users.total': accounts('Contas mais recentes', ''),
  'users.new7': accounts(
    'Contas novas (7 dias)',
    `AND u.created_at >= ${D(7)}`,
  ),
  'users.active7': sessionsBy('Entraram nos últimos 7 dias', D(7)),
  'users.pending-email': accounts(
    'E-mail por confirmar',
    `AND (u.status = 'PENDING' OR u.email_verified_at IS NULL)`,
    'u.created_at',
  ),
  'users.suspended': {
    title: 'Contas suspensas',
    columns: [
      col('name', 'Nome'),
      col('email', 'E-mail'),
      col('reason', 'Motivo'),
      col('when', 'Suspensa em', 'date'),
    ],
    sql: `SELECT u.id, u.email, p.display_name, bn.reason, bn.banned_at
            FROM identity.users u JOIN identity.student_profiles p ON p.user_id = u.id
            LEFT JOIN identity.account_bans bn ON bn.user_id = u.id
           WHERE u.deleted_at IS NULL AND u.status = 'SUSPENDED'
           ORDER BY bn.banned_at DESC NULLS LAST LIMIT ${LIMIT}`,
    cells: (r) => ({
      name: text(r.display_name),
      email: text(r.email),
      reason: excerpt(r.reason, 60),
      when: date(r.banned_at),
    }),
    to: userTo,
    moreTo: '/usuarios/lista?status=SUSPENDED',
  },
  'users.minors': {
    title: 'Menores de 18 anos',
    columns: [
      col('name', 'Nome'),
      col('age', 'Idade', 'number'),
      col('plan', 'Plano', 'badge'),
      col('when', 'Desde', 'date'),
    ],
    sql: `SELECT u.id, p.display_name, date_part('year', age(p.birth_date)) AS age, ${PLAN} AS plan, u.created_at
            FROM ${USER_JOIN}
           WHERE u.deleted_at IS NULL AND p.birth_date > (now() - interval '18 years')::date
           ORDER BY u.created_at DESC LIMIT ${LIMIT}`,
    cells: (r) => ({
      name: text(r.display_name),
      age: num(r.age),
      plan: PLAN_LABEL[String(r.plan)] ?? text(r.plan),
      when: date(r.created_at),
    }),
    to: userTo,
    moreTo: '/usuarios/lista',
  },
  'users.at-risk': eventsByUser(
    'Contas com ocorrências (30 dias)',
    `e.created_at >= ${D(30)}`,
  ),
  'users.beta': {
    title: 'Beta: quem vence primeiro',
    columns: [
      col('name', 'Nome'),
      col('plan', 'Plano', 'badge'),
      col('until', 'Vence em', 'date'),
    ],
    sql: `SELECT u.id, p.display_name, b.plan, b.expires_at
            FROM identity.beta_enrollments b JOIN identity.users u ON u.id = b.user_id
            JOIN identity.student_profiles p ON p.user_id = u.id
           WHERE b.expires_at > now() AND u.deleted_at IS NULL
           ORDER BY b.expires_at LIMIT ${LIMIT}`,
    cells: (r) => ({
      name: text(r.display_name),
      plan: PLAN_LABEL[String(r.plan)] ?? text(r.plan),
      until: date(r.expires_at),
    }),
    to: userTo,
    moreTo: '/usuarios/lista',
  },

  'support.open': tickets(
    'Tickets em aberto',
    `t.status <> 'RESOLVED'`,
    `(t.category = 'lgpd') DESC, t.created_at`,
  ),
  'support.overdue': tickets(
    'Fora do prazo',
    `t.status <> 'RESOLVED' AND t.due_at < now()`,
    't.due_at',
  ),
  'support.waiting': tickets(
    'Aguardando a pessoa',
    `t.status = 'WAITING_USER'`,
    't.updated_at',
  ),
  'support.lgpd': tickets(
    'Pedidos de LGPD em aberto',
    `t.status <> 'RESOLVED' AND t.category = 'lgpd'`,
    't.due_at',
  ),
  'support.new7': tickets(
    'Novos (7 dias)',
    `t.created_at >= ${D(7)}`,
    't.created_at DESC',
  ),
  'support.resolved30': tickets(
    'Resolvidos (30 dias)',
    `t.resolved_at >= ${D(30)}`,
    't.resolved_at DESC',
  ),
  'support.resolution': {
    ...tickets(
      'Mais demorados para resolver (30 dias)',
      `t.resolved_at >= ${D(30)}`,
      't.resolved_at - t.created_at DESC',
    ),
    columns: [
      col('subject', 'Assunto'),
      col('who', 'Quem'),
      col('hours', 'Até resolver', 'hours'),
      col('when', 'Aberto em', 'date'),
    ],
    sql: `SELECT t.id, t.subject, t.requester_name, t.created_at,
                 round(extract(epoch FROM (t.resolved_at - t.created_at)) / 3600, 1) AS hours
            FROM platform.support_tickets t WHERE t.resolved_at >= ${D(30)}
           ORDER BY t.resolved_at - t.created_at DESC LIMIT ${LIMIT}`,
    cells: (r) => ({
      subject: text(r.subject),
      who: text(r.requester_name),
      hours: num(r.hours),
      when: date(r.created_at),
    }),
  },
  'support.first-response': {
    ...tickets('Primeiras respostas mais lentas (30 dias)', 'true'),
    columns: [
      col('subject', 'Assunto'),
      col('who', 'Quem'),
      col('hours', 'Até responder', 'hours'),
      col('when', 'Aberto em', 'date'),
    ],
    sql: `SELECT t.id, t.subject, t.requester_name, t.created_at,
                 round(extract(epoch FROM (r.first_reply - t.created_at)) / 3600, 1) AS hours
            FROM platform.support_tickets t
            JOIN LATERAL (SELECT min(m.created_at) AS first_reply FROM platform.support_messages m
                           WHERE m.ticket_id = t.id AND m.author = 'ADMIN') r ON r.first_reply IS NOT NULL
           WHERE t.created_at >= ${D(30)} ORDER BY r.first_reply - t.created_at DESC LIMIT ${LIMIT}`,
    cells: (r) => ({
      subject: text(r.subject),
      who: text(r.requester_name),
      hours: num(r.hours),
      when: date(r.created_at),
    }),
  },

  'reports.open': reports('Denúncias abertas', 'r.resolved_at IS NULL'),
  'reports.resolved30': reports(
    'Decididas (30 dias)',
    `r.resolved_at >= ${D(30)}`,
    'r.resolved_at DESC',
  ),
  'reports.suspended30': reports(
    'Autores suspensos por denúncia (30 dias)',
    `r.resolution = 'AUTHOR_SUSPENDED' AND r.resolved_at >= ${D(30)}`,
    'r.resolved_at DESC',
  ),
  'reports.resolution': reports(
    'Decisões mais demoradas (30 dias)',
    `r.resolved_at >= ${D(30)}`,
    'r.resolved_at - r.created_at DESC',
  ),
  'reports.at-risk': eventsByUser(
    'Contas com ocorrências (30 dias)',
    `e.created_at >= ${D(30)}`,
  ),
  'reports.contact30': eventsByUser(
    'Troca de contato (30 dias)',
    `e.kind = 'CONTACT_EXCHANGE' AND e.created_at >= ${D(30)}`,
  ),
  'reports.sexual30': eventsByUser(
    'Conteúdo sexual bloqueado (30 dias)',
    `e.kind = 'SEXUAL_BLOCKED' AND e.created_at >= ${D(30)}`,
  ),
  'reports.repeat': {
    title: 'Autores com 2 ou mais denúncias',
    columns: [
      col('name', 'Autor'),
      col('reports', 'Denúncias', 'number'),
      col('last', 'Última', 'date'),
    ],
    sql: `SELECT m.sender_id AS id, ap.name, count(*) AS reports, max(r.created_at) AS last
            FROM ${REPORT_FROM} GROUP BY m.sender_id, ap.name HAVING count(*) >= 2
           ORDER BY reports DESC, last DESC LIMIT ${LIMIT}`,
    cells: (r) => ({
      name: text(r.name),
      reports: num(r.reports),
      last: date(r.last),
    }),
    to: userTo,
    moreTo: '/denuncias/fila',
  },

  'feedback.new': feedback('Feedback novo', `f.status = 'NEW'`),
  'feedback.bugs': feedback(
    'Falhas em aberto',
    `f.category = 'bug' AND f.status <> 'RESOLVED'`,
    'f.created_at',
  ),
  'feedback.read': feedback('Lidos, esperando resolução', `f.status = 'READ'`),
  'feedback.total30': feedback(
    'Recebidos (30 dias)',
    `f.created_at >= ${D(30)}`,
  ),
  'feedback.suggestions': feedback(
    'Sugestões (30 dias)',
    `f.category = 'sugestao' AND f.created_at >= ${D(30)}`,
  ),
  'feedback.praise': feedback(
    'Elogios (30 dias)',
    `f.category = 'elogio' AND f.created_at >= ${D(30)}`,
  ),

  // BR-IMPORT-010: os materiais do mesmo período do indicador; cada linha abre a revisão.
  'learning.materials': {
    title: 'Materiais enviados (30 dias)',
    columns: [
      col('when', 'Enviado em', 'date'),
      col('name', 'Aluno'),
      col('kind', 'Tipo', 'badge'),
      col('status', 'Leitura', 'badge'),
      col('review', 'Revisão', 'badge'),
    ],
    sql: `SELECT i.id, i.created_at, p.display_name, i.kind, i.status, i.review_status
            FROM learning.content_imports i
            LEFT JOIN identity.student_profiles p ON p.user_id = i.user_id
           WHERE i.created_at >= ${D(30)}
           ORDER BY i.created_at DESC LIMIT 50`,
    cells: (r) => ({
      when: date(r.created_at),
      name: text(r.display_name),
      kind: String(r.kind).toUpperCase(),
      status: IMPORT_STATUS_LABEL[String(r.status)] ?? text(r.status),
      review: REVIEW_LABEL[String(r.review_status)] ?? 'Pendente',
    }),
    to: (r) => `/conteudo/materiais/${String(r.id)}`,
    moreTo: null,
    note: 'Os 50 mais recentes. Abra um material para ver o texto e aprovar ou não.',
  },
  'learning.students': studyBy(
    'Alunos que mais estudaram (30 dias)',
    'sessions DESC, last DESC',
  ),
  'learning.study-time': studyBy(
    'Mais horas de estudo (30 dias)',
    'hours DESC NULLS LAST, last DESC',
  ),
  'learning.accuracy': {
    title: 'Acerto por aluno (30 dias)',
    columns: [
      col('name', 'Aluno'),
      col('answers', 'Respondidas', 'number'),
      col('correct', 'Certas', 'number'),
      col('pct', 'Acerto', 'percent'),
    ],
    sql: `SELECT a.student_id AS id, p.display_name, count(*) AS answers,
                 count(*) FILTER (WHERE a.correct) AS correct,
                 round(100.0 * count(*) FILTER (WHERE a.correct) / count(*)) AS pct
            FROM learning.attempts a
            LEFT JOIN identity.student_profiles p ON p.user_id = a.student_id
           WHERE a.correct IS NOT NULL AND a.created_at >= ${D(30)}
           GROUP BY a.student_id, p.display_name ORDER BY answers DESC LIMIT ${LIMIT}`,
    cells: (r) => ({
      name: text(r.display_name),
      answers: num(r.answers),
      correct: num(r.correct),
      pct: num(r.pct),
    }),
    to: userTo,
    moreTo: '/usuarios/lista',
  },
  'learning.flashcards': {
    title: 'Quem mais revisou flashcards (7 dias)',
    columns: [
      col('name', 'Aluno'),
      col('reviewed', 'Revisados', 'number'),
      col('due', 'Vencidos agora', 'number'),
      col('last', 'Última revisão', 'date'),
    ],
    sql: `SELECT f.user_id AS id, p.display_name,
                 count(*) FILTER (WHERE f.last_reviewed_at >= ${D(7)}) AS reviewed,
                 count(*) FILTER (WHERE f.due_at <= now()) AS due,
                 max(f.last_reviewed_at) AS last
            FROM learning.flashcards f
            LEFT JOIN identity.student_profiles p ON p.user_id = f.user_id
           GROUP BY f.user_id, p.display_name
          HAVING count(*) FILTER (WHERE f.last_reviewed_at >= ${D(7)}) > 0
           ORDER BY reviewed DESC LIMIT ${LIMIT}`,
    cells: (r) => ({
      name: text(r.display_name),
      reviewed: num(r.reviewed),
      due: num(r.due),
      last: date(r.last),
    }),
    to: userTo,
    moreTo: '/usuarios/lista',
  },
  'learning.documents': {
    title: 'Documentos do Agent',
    columns: [
      col('file', 'Arquivo'),
      col('owner', 'Dono'),
      col('status', 'Indexação', 'badge'),
      col('error', 'Erro'),
      col('when', 'Atualizado em', 'date'),
    ],
    // Falhas primeiro, depois a fila: é o que pede ação.
    sql: `SELECT d.owner_user_id AS id, d.filename, p.display_name, d.index_status, d.index_error, d.updated_at
            FROM agent.documents d
            LEFT JOIN identity.student_profiles p ON p.user_id = d.owner_user_id
           WHERE d.deleted_at IS NULL
           ORDER BY CASE d.index_status WHEN 'FAILED' THEN 0 WHEN 'INDEXING' THEN 1 WHEN 'PENDING' THEN 2 ELSE 3 END,
                    d.updated_at DESC LIMIT ${LIMIT}`,
    cells: (r) => ({
      file: text(r.filename),
      owner: text(r.display_name),
      status: DOC_STATUS_LABEL[String(r.index_status)] ?? text(r.index_status),
      error: r.index_error == null ? null : excerpt(r.index_error, 60),
      when: date(r.updated_at),
    }),
    to: userTo,
    moreTo: null,
    note: 'Falhas e fila aparecem primeiro.',
  },
  'learning.catalog': {
    title: 'Programas publicados',
    columns: [
      col('name', 'Programa'),
      col('code', 'Código'),
      col('topics', 'Assuntos', 'number'),
      col('when', 'Atualizado em', 'date'),
    ],
    sql: `SELECT pr.name, pr.code, pr.updated_at,
                 (SELECT count(*) FROM catalog.program_topics pt WHERE pt.program_id = pr.id) AS topics
            FROM catalog.programs pr WHERE pr.active
           ORDER BY pr.updated_at DESC LIMIT ${LIMIT}`,
    cells: (r) => ({
      name: text(r.name),
      code: text(r.code),
      topics: num(r.topics),
      when: date(r.updated_at),
    }),
    moreTo: '/conteudo/curadoria',
  },
  'learning.curation': {
    title: 'Esperando revisão humana',
    columns: [
      col('kind', 'Tipo', 'badge'),
      col('title', 'Fonte'),
      col('researcher', 'Pesquisador'),
      col('when', 'Enviado em', 'date'),
    ],
    sql: `SELECT 'Catálogo' AS kind, s.title, i.researcher, i.created_at
            FROM content.catalog_imports i JOIN content.sources s ON s.id = i.source_id
           WHERE i.status = 'REVIEW'
          UNION ALL
          SELECT 'Conhecimento', s.title, k.researcher, k.created_at
            FROM content.knowledge_imports k JOIN content.sources s ON s.id = k.source_id
           WHERE k.status = 'REVIEW'
           ORDER BY created_at LIMIT ${LIMIT}`,
    cells: (r) => ({
      kind: text(r.kind),
      title: excerpt(r.title),
      researcher: text(r.researcher),
      when: date(r.created_at),
    }),
    moreTo: '/conteudo/curadoria',
    note: 'Os mais antigos primeiro.',
  },
  'learning.gaps': {
    title: 'Assuntos pedidos que o catálogo não tem (30 dias)',
    columns: [
      col('topic', 'Assunto'),
      col('times', 'Pedidos', 'number'),
      col('last', 'Último pedido', 'date'),
    ],
    sql: `SELECT lower(trim(h)) AS topic, count(*) AS times, max(i.created_at) AS last
            FROM learning.content_imports i, unnest(i.unmatched) h
           WHERE i.created_at >= ${D(30)}
           GROUP BY 1 ORDER BY times DESC, last DESC LIMIT ${LIMIT}`,
    cells: (r) => ({
      topic: text(r.topic),
      times: num(r.times),
      last: date(r.last),
    }),
    moreTo: '/conteudo/lacunas',
  },
  'learning.tutor': {
    title: 'Quem mais perguntou ao tutor (30 dias)',
    columns: [
      col('name', 'Aluno'),
      col('questions', 'Perguntas', 'number'),
      col('last', 'Última', 'date'),
    ],
    sql: `SELECT e.student_id AS id, p.display_name, count(*) AS questions, max(e.created_at) AS last
            FROM ai.usage_events e
            LEFT JOIN identity.student_profiles p ON p.user_id = e.student_id
           WHERE e.success AND e.operation = 'tutor.chat' AND e.student_id IS NOT NULL
             AND e.created_at >= ${D(30)}
           GROUP BY e.student_id, p.display_name ORDER BY questions DESC LIMIT ${LIMIT}`,
    cells: (r) => ({
      name: text(r.display_name),
      questions: num(r.questions),
      last: date(r.last),
    }),
    to: userTo,
    moreTo: '/usuarios/lista',
  },
  'learning.ai-failures': {
    title: 'Falhas da IA por modelo e erro (30 dias)',
    columns: [
      col('model', 'Modelo'),
      col('error', 'Erro', 'badge'),
      col('times', 'Vezes', 'number'),
      col('last', 'Última', 'date'),
    ],
    sql: `SELECT e.provider || ' / ' || e.model AS model, COALESCE(e.error_code, 'SEM_CODIGO') AS error,
                 count(*) AS times, max(e.created_at) AS last
            FROM ai.usage_events e
           WHERE NOT e.success AND e.error_code IS DISTINCT FROM 'RESERVATION_PENDING'
             AND e.created_at >= ${D(30)}
           GROUP BY 1, 2 ORDER BY times DESC LIMIT ${LIMIT}`,
    cells: (r) => ({
      model: text(r.model),
      error: text(r.error),
      times: num(r.times),
      last: date(r.last),
    }),
    moreTo: null,
  },

  'billing.paying': subscriptions(
    'Com acesso pago',
    `s.paid_until > ${LOCAL_TODAY}`,
    's.paid_until',
  ),
  'billing.awaiting': subscriptions(
    'Aguardando pagamento',
    `s.status = 'AWAITING_PAYMENT'`,
    's.updated_at',
  ),
  'billing.past-due': subscriptions(
    'Em atraso',
    `s.status = 'PAST_DUE'`,
    's.updated_at',
  ),
  'billing.stuck': subscriptions(
    'Sem confirmação do serviço de pagamentos',
    `s.status IN ('CREATING', 'UNCERTAIN')`,
    's.updated_at',
  ),
  'billing.new': subscriptions(
    'Assinaturas iniciadas (30 dias)',
    `s.created_at >= ${D(30)}`,
    's.created_at DESC',
  ),
  'billing.canceled': subscriptions(
    'Cancelamentos (30 dias)',
    `s.status = 'CANCELED' AND s.updated_at >= ${D(30)}`,
    's.updated_at DESC',
  ),

  'audit.actions24h': actions(
    'Ações nas últimas 24 h',
    `a.created_at >= now() - interval '24 hours'`,
  ),
  'audit.actions7d': actions(
    'Ações nos últimos 7 dias',
    `a.created_at >= ${D(7)}`,
  ),
  'audit.admins7d': {
    title: 'Admins que agiram (7 dias)',
    columns: [
      col('admin', 'Admin'),
      col('actions', 'Ações', 'number'),
      col('last', 'Última', 'date'),
    ],
    sql: `SELECT COALESCE(p.display_name, 'Script') AS admin, count(*) AS actions, max(a.created_at) AS last
            FROM platform.admin_actions a LEFT JOIN identity.student_profiles p ON p.user_id = a.admin_id
           WHERE a.created_at >= ${D(7)} GROUP BY 1 ORDER BY actions DESC LIMIT ${LIMIT}`,
    cells: (r) => ({
      admin: text(r.admin),
      actions: num(r.actions),
      last: date(r.last),
    }),
    moreTo: '/auditoria/registro',
  },
  'audit.suspensions30': actions(
    'Suspensões (30 dias)',
    `a.action = 'SUSPEND_USER' AND a.created_at >= ${D(30)}`,
  ),
  'audit.tickets30': actions(
    'Tickets resolvidos (30 dias)',
    `a.action = 'TICKET_RESOLVED' AND a.created_at >= ${D(30)}`,
  ),
  'audit.last': actions('Últimos registros', 'true'),
};

export async function queryDrilldown(
  client: RawSqlClient,
  id: string,
): Promise<DrilldownData | null> {
  const def = DRILLDOWNS[id];
  if (!def) return null;
  const result = await client.query<Row>(def.sql);
  return {
    id,
    title: def.title,
    columns: def.columns,
    rows: result.rows.map((row) => ({
      cells: def.cells(row),
      to: def.to?.(row) ?? null,
    })),
    moreTo: def.moreTo,
    note: def.note ?? null,
  };
}
