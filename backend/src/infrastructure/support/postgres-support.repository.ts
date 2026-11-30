import type {
  SupportMessageRow,
  SupportRepository,
  SupportTicketDetail,
  SupportTicketRow,
} from '../../core/ports/support-repository.js';
import { effectivePlan } from '../../core/subscription/beta.js';
import type { SubscriptionPlan } from '../../core/subscription/plan-catalog.js';
import {
  statusAfterMessage,
  ticketPriority,
  type TicketCategory,
  type TicketStatus,
} from '../../core/support/support-ticket.js';
import {
  RawSqlClient,
  RlsDatabaseContext,
} from '../../platform/database/rls-database-context.js';

type Row = Record<string, unknown>;
const iso = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : String(value);

/** Plano da conta com o e-mail do ticket (o do beta vigente conta), sem expor a conta se não houver. */
const TICKET_SELECT = `
  t.id, t.requester_name, t.requester_email, t.category, t.subject, t.status,
  t.due_at, t.created_at, t.updated_at,
  u.id AS account_id, u.status AS account_status, u.plan AS paid_plan,
  b.plan AS beta_plan, b.enrolled_at AS beta_enrolled_at, b.expires_at AS beta_expires_at`;
const TICKET_FROM = `
  FROM platform.support_tickets t
  LEFT JOIN identity.users u ON lower(u.email) = lower(t.requester_email)
  LEFT JOIN identity.beta_enrollments b ON b.user_id = u.id`;

function mapTicket(row: Row, now = new Date()): SupportTicketRow {
  const paid = (row.paid_plan as SubscriptionPlan | null) ?? null;
  const beta =
    row.beta_plan && row.beta_enrolled_at && row.beta_expires_at
      ? {
          plan: row.beta_plan as SubscriptionPlan,
          enrolledAt: new Date(row.beta_enrolled_at as Date | string),
          expiresAt: new Date(row.beta_expires_at as Date | string),
        }
      : null;
  const plan = paid ? effectivePlan(paid, beta, now) : null;
  const category = row.category as TicketCategory;
  const status = row.status as TicketStatus;
  const dueAt = row.due_at ? new Date(row.due_at as Date | string) : null;
  return {
    id: String(row.id),
    name: String(row.requester_name),
    email: String(row.requester_email),
    category,
    subject: String(row.subject),
    status,
    priority: ticketPriority({ category, plan }),
    plan,
    dueAt: dueAt ? dueAt.toISOString() : null,
    overdue:
      status !== 'RESOLVED' &&
      dueAt !== null &&
      dueAt.getTime() < now.getTime(),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

export class PostgresSupportRepository implements SupportRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  create(
    ticket: Parameters<SupportRepository['create']>[0],
    dueAt: Date | null,
  ) {
    return this.database.runAsService(async (client) => {
      const created = await client.query<{
        id: string;
        created_at: Date | string;
      }>(
        `INSERT INTO platform.support_tickets
           (requester_name, requester_email, category, subject, due_at)
         VALUES ($1, $2, $3, $4, $5) RETURNING id, created_at`,
        [ticket.name, ticket.email, ticket.category, ticket.subject, dueAt],
      );
      const row = created.rows[0]!;
      await client.query(
        `INSERT INTO platform.support_messages (ticket_id, author, body)
         VALUES ($1, 'USER', $2)`,
        [row.id, ticket.message],
      );
      return { id: row.id, createdAt: iso(row.created_at) };
    });
  }

  list(
    adminId: string,
    filter: Parameters<SupportRepository['list']>[1],
  ): Promise<{ items: SupportTicketRow[]; total: number }> {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const where: string[] = [];
      const bind: unknown[] = [];
      if (filter.status) {
        bind.push(filter.status);
        where.push(`t.status = $${bind.length}`);
      }
      if (filter.category) {
        bind.push(filter.category);
        where.push(`t.category = $${bind.length}`);
      }
      if (filter.search) {
        bind.push(`%${filter.search.toLowerCase()}%`);
        where.push(
          `(lower(t.subject) LIKE $${bind.length} OR lower(t.requester_email) LIKE $${bind.length} OR lower(t.requester_name) LIKE $${bind.length})`,
        );
      }
      const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const total = await client.query<{ n: string }>(
        `SELECT count(*) AS n ${TICKET_FROM} ${clause}`,
        bind,
      );
      const rows = await client.query<Row>(
        `SELECT ${TICKET_SELECT} ${TICKET_FROM} ${clause}
          ORDER BY (t.status = 'RESOLVED'),
                   COALESCE(t.category = 'lgpd' OR u.plan = 'apex'
                    OR (b.plan = 'apex' AND b.expires_at > now()), false) DESC,
                   t.created_at
          LIMIT $${bind.length + 1} OFFSET $${bind.length + 2}`,
        [...bind, filter.page.pageSize, filter.page.offset],
      );
      return {
        items: rows.rows.map((row) => mapTicket(row)),
        total: Number(total.rows[0]?.n ?? 0),
      };
    });
  }

  detail(adminId: string, id: string): Promise<SupportTicketDetail | null> {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const found = await client.query<Row>(
        `SELECT ${TICKET_SELECT} ${TICKET_FROM} WHERE t.id = $1`,
        [id],
      );
      const row = found.rows[0];
      if (!row) return null;
      const messages = await client.query<Row>(
        `SELECT m.id, m.author, m.body, m.emailed_at, m.created_at, p.display_name
           FROM platform.support_messages m
           LEFT JOIN identity.student_profiles p ON p.user_id = m.admin_id
          WHERE m.ticket_id = $1 ORDER BY m.created_at, m.id`,
        [id],
      );
      return {
        ...mapTicket(row),
        account: row.account_id
          ? { id: String(row.account_id), status: String(row.account_status) }
          : null,
        messages: messages.rows.map((message): SupportMessageRow => ({
          id: String(message.id),
          author: message.author as 'USER' | 'ADMIN',
          authorName: message.display_name
            ? String(message.display_name)
            : null,
          body: String(message.body),
          emailed: message.emailed_at != null,
          createdAt: iso(message.created_at),
        })),
      };
    });
  }

  reply(adminId: string, id: string, body: string, emailed: boolean) {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const updated = await client.query(
        `UPDATE platform.support_tickets SET status = $2, updated_at = now() WHERE id = $1`,
        [id, statusAfterMessage('ADMIN')],
      );
      if (updated.rowCount !== 1) return false;
      await client.query(
        `INSERT INTO platform.support_messages (ticket_id, author, admin_id, body, emailed_at)
         VALUES ($1, 'ADMIN', $2, $3, CASE WHEN $4 THEN now() END)`,
        [id, adminId, body, emailed],
      );
      await this.audit(client, adminId, 'TICKET_REPLY', id, null);
      return true;
    });
  }

  setStatus(adminId: string, id: string, status: TicketStatus, reason: string) {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const updated = await client.query(
        `UPDATE platform.support_tickets
            SET status = $2, updated_at = now(),
                resolved_at = CASE WHEN $2 = 'RESOLVED' THEN now() END
          WHERE id = $1`,
        [id, status],
      );
      if (updated.rowCount !== 1) return false;
      await this.audit(client, adminId, `TICKET_${status}`, id, reason);
      return true;
    });
  }

  counts(adminId: string) {
    return this.database.runAsUser(adminId, 'ADMIN', async (client) => {
      const result = await client.query<Row>(
        `SELECT count(*) FILTER (WHERE status <> 'RESOLVED') AS open,
                count(*) FILTER (WHERE status <> 'RESOLVED' AND due_at < now()) AS overdue
           FROM platform.support_tickets`,
      );
      const row = result.rows[0] ?? {};
      return { open: Number(row.open ?? 0), overdue: Number(row.overdue ?? 0) };
    });
  }

  private async audit(
    client: RawSqlClient,
    adminId: string,
    action: string,
    ticketId: string,
    reason: string | null,
  ): Promise<void> {
    await client.query(
      `INSERT INTO platform.admin_actions (admin_id, action, target_type, target_id, reason)
       VALUES ($1, $2, 'SUPPORT_TICKET', $3, $4)`,
      [adminId, action, ticketId, reason],
    );
  }
}
