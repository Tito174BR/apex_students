import type { AccountRole } from '../../core/ports/auth-repository.js';
import type {
  Flashcard,
  FlashcardCounts,
  FlashcardRepository,
} from '../../core/ports/flashcard-repository.js';
import type {
  FlashcardInput,
  ReviewState,
} from '../../core/study/flashcards.js';
import {
  RawSqlClient,
  RlsDatabaseContext,
} from '../../platform/database/rls-database-context.js';

interface Row {
  id: string;
  front: string;
  back: string;
  topic_id: string | null;
  discipline: string | null;
  box: number;
  reviews: number;
  lapses: number;
  due_at: Date | string;
  last_reviewed_at: Date | string | null;
  created_at: Date | string;
}

const COLUMNS = `id, front, back, topic_id, discipline, box, reviews, lapses,
  due_at, last_reviewed_at, created_at`;

/** Dia civil de São Paulo, como o `paidUntil` e as cotas de IA. */
const TODAY = `(now() AT TIME ZONE 'America/Sao_Paulo')::date`;

export class PostgresFlashcardRepository implements FlashcardRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  list(
    userId: string,
    role: AccountRole,
    filter: { dueOnly: boolean; limit: number },
  ): Promise<Flashcard[]> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<Row>(
        `SELECT ${COLUMNS} FROM learning.flashcards
          WHERE user_id = $1 ${filter.dueOnly ? 'AND due_at <= now()' : ''}
          ORDER BY ${filter.dueOnly ? 'due_at ASC' : 'created_at DESC'}
          LIMIT $2`,
        [userId, filter.limit],
      );
      return result.rows.map(toCard);
    });
  }

  counts(userId: string, role: AccountRole): Promise<FlashcardCounts> {
    return this.database.runAsUser(userId, role, (client) =>
      this.readCounts(client, userId),
    );
  }

  create(
    userId: string,
    role: AccountRole,
    input: FlashcardInput,
    decide: (counts: FlashcardCounts) => { ok: boolean },
    initial: ReviewState,
  ) {
    return this.database.runAsUser(userId, role, async (client) => {
      // Trava a conta no começo: dois pedidos simultâneos contam e criam em fila.
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `flashcards:${userId}`,
      ]);
      const counts = await this.readCounts(client, userId);
      if (!decide(counts).ok) return { blocked: counts };
      const result = await client.query<Row>(
        `INSERT INTO learning.flashcards
           (user_id, front, back, topic_id, discipline, box, reviews, lapses, due_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING ${COLUMNS}`,
        [
          userId,
          input.front,
          input.back,
          input.topicId,
          input.discipline,
          initial.box,
          initial.reviews,
          initial.lapses,
          initial.dueAt,
        ],
      );
      // O saldo do dia conta criações, não cartões existentes: excluir não devolve saldo.
      await client.query(
        `INSERT INTO learning.flashcard_daily_usage (user_id, day, created)
         VALUES ($1, ${TODAY}, 1)
         ON CONFLICT (user_id, day) DO UPDATE
           SET created = learning.flashcard_daily_usage.created + 1`,
        [userId],
      );
      return { card: toCard(result.rows[0]!) };
    });
  }

  update(userId: string, role: AccountRole, id: string, input: FlashcardInput) {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<Row>(
        `UPDATE learning.flashcards
            SET front = $3, back = $4, topic_id = $5, discipline = $6
          WHERE id = $1 AND user_id = $2
          RETURNING ${COLUMNS}`,
        [id, userId, input.front, input.back, input.topicId, input.discipline],
      );
      return result.rows[0] ? toCard(result.rows[0]) : null;
    });
  }

  remove(userId: string, role: AccountRole, id: string) {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query(
        `DELETE FROM learning.flashcards WHERE id = $1 AND user_id = $2`,
        [id, userId],
      );
      return result.rowCount === 1;
    });
  }

  review(
    userId: string,
    role: AccountRole,
    id: string,
    next: (current: ReviewState) => ReviewState,
    now: Date,
  ) {
    return this.database.runAsUser(userId, role, async (client) => {
      const current = await client.query<Row>(
        `SELECT ${COLUMNS} FROM learning.flashcards
          WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [id, userId],
      );
      const row = current.rows[0];
      if (!row) return null;
      const state = next({
        box: Number(row.box),
        reviews: Number(row.reviews),
        lapses: Number(row.lapses),
        dueAt: new Date(row.due_at),
      });
      const result = await client.query<Row>(
        `UPDATE learning.flashcards
            SET box = $3, reviews = $4, lapses = $5, due_at = $6, last_reviewed_at = $7
          WHERE id = $1 AND user_id = $2
          RETURNING ${COLUMNS}`,
        [id, userId, state.box, state.reviews, state.lapses, state.dueAt, now],
      );
      return toCard(result.rows[0]!);
    });
  }

  private async readCounts(
    client: RawSqlClient,
    userId: string,
  ): Promise<FlashcardCounts> {
    const result = await client.query<{
      total: string | number;
      due: string | number;
      created_today: string | number;
    }>(
      `SELECT count(*) AS total,
              count(*) FILTER (WHERE due_at <= now()) AS due,
              COALESCE((SELECT u.created FROM learning.flashcard_daily_usage u
                         WHERE u.user_id = $1 AND u.day = ${TODAY}), 0) AS created_today
         FROM learning.flashcards WHERE user_id = $1`,
      [userId],
    );
    const row = result.rows[0];
    return {
      total: Number(row?.total ?? 0),
      due: Number(row?.due ?? 0),
      createdToday: Number(row?.created_today ?? 0),
    };
  }
}

function toCard(row: Row): Flashcard {
  return {
    id: row.id,
    front: row.front,
    back: row.back,
    topicId: row.topic_id,
    discipline: row.discipline,
    box: Number(row.box),
    reviews: Number(row.reviews),
    lapses: Number(row.lapses),
    dueAt: new Date(row.due_at).toISOString(),
    lastReviewedAt: row.last_reviewed_at
      ? new Date(row.last_reviewed_at).toISOString()
      : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}
