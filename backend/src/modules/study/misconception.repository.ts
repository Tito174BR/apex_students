import type { Pool, PoolClient } from 'pg';
import type {
  ConfirmMisconceptionInput,
  MisconceptionStatus,
} from '../../core/study/misconception.js';

export interface StoredMisconception {
  id: string;
  conceptId: string;
  description: string;
  status: MisconceptionStatus;
  evidenceCount: number;
  confidence: number;
  createdAt: string;
  updatedAt: string;
}

interface MisconceptionRow {
  id: string;
  concept_id: string;
  description: string;
  status: MisconceptionStatus;
  evidence_count: number;
  confidence: string | number;
  created_at: Date | string;
  updated_at: Date | string;
}

export class MisconceptionRepository {
  constructor(private readonly pool: Pool | null) {}

  get available(): boolean {
    return this.pool !== null;
  }

  confirm(
    studentId: string,
    input: ConfirmMisconceptionInput,
  ): Promise<StoredMisconception> {
    return this.withServiceContext(async (client) => {
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM cognition.misconceptions
         WHERE student_id = $1 AND concept_id = $2
           AND lower(description) = lower($3)
         ORDER BY updated_at DESC
         LIMIT 1 FOR UPDATE`,
        [studentId, input.conceptId, input.description],
      );
      const result = existing.rows[0]
        ? await client.query<MisconceptionRow>(
            `UPDATE cognition.misconceptions
             SET status = 'CONFIRMED', evidence_count = evidence_count + 1,
                 confidence = greatest(confidence, $3), resolved_at = NULL
             WHERE id = $1 AND student_id = $2
             RETURNING id, concept_id, description, status, evidence_count,
                       confidence, created_at, updated_at`,
            [existing.rows[0].id, studentId, input.confidence],
          )
        : await client.query<MisconceptionRow>(
            `INSERT INTO cognition.misconceptions
               (student_id, concept_id, description, status, confidence)
             VALUES ($1, $2, $3, 'CONFIRMED', $4)
             RETURNING id, concept_id, description, status, evidence_count,
                       confidence, created_at, updated_at`,
            [studentId, input.conceptId, input.description, input.confidence],
          );
      return mapMisconception(result.rows[0]);
    });
  }

  updateStatus(
    studentId: string,
    id: string,
    status: Exclude<MisconceptionStatus, 'CONFIRMED'>,
    allowedCurrent: readonly MisconceptionStatus[],
  ): Promise<StoredMisconception | null> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<MisconceptionRow>(
        `UPDATE cognition.misconceptions
         SET status = $3,
             resolved_at = CASE WHEN $3 = 'RESOLVED' THEN now() ELSE NULL END
         WHERE id = $1 AND student_id = $2
           AND status = ANY($4::cognition.misconception_status[])
         RETURNING id, concept_id, description, status, evidence_count,
                   confidence, created_at, updated_at`,
        [id, studentId, status, [...allowedCurrent]],
      );
      return result.rows[0] ? mapMisconception(result.rows[0]) : null;
    });
  }

  private async withServiceContext<T>(
    operation: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    if (!this.pool) throw new Error('database is not configured');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('app.current_role', 'SERVICE', true)",
      );
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

function mapMisconception(row: MisconceptionRow): StoredMisconception {
  return {
    id: row.id,
    conceptId: row.concept_id,
    description: row.description,
    status: row.status,
    evidenceCount: row.evidence_count,
    confidence: Number(row.confidence),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}
