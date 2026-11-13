import type { Pool, PoolClient } from 'pg';

export interface PlanFeature {
  icon: string;
  label: string;
}

export interface Plan {
  code: 'FREE' | 'PRO' | 'APEX';
  name: string;
  priceCents: number;
  priceSuffix: string | null;
  description: string;
  featured: boolean;
  monthlyAiTokens: number;
  dailyQuestions: number;
  maxActiveObjectives: number;
  features: PlanFeature[];
}

export class PlansRepository {
  constructor(private readonly pool: Pool | null) {}

  get available(): boolean {
    return this.pool !== null;
  }

  async list(): Promise<Plan[]> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<PlanRow>(
        `SELECT code, name, price_cents, price_suffix, description, featured,
                monthly_ai_tokens, daily_questions, max_active_objectives, features
         FROM billing.plans
         ORDER BY price_cents`,
      );
      return result.rows.map(toPlan);
    });
  }

  async findForUser(userId: string): Promise<Plan | null> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<PlanRow>(
        `SELECT p.code, p.name, p.price_cents, p.price_suffix, p.description,
                p.featured, p.monthly_ai_tokens, p.daily_questions,
                p.max_active_objectives, p.features
         FROM identity.users u
         JOIN billing.plans p ON p.code = u.plan_code
         WHERE u.id = $1 AND u.deleted_at IS NULL`,
        [userId],
      );
      return result.rows[0] ? toPlan(result.rows[0]) : null;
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

interface PlanRow {
  code: Plan['code'];
  name: string;
  price_cents: number;
  price_suffix: string | null;
  description: string;
  featured: boolean;
  monthly_ai_tokens: number;
  daily_questions: number;
  max_active_objectives: number;
  features: PlanFeature[];
}

function toPlan(row: PlanRow): Plan {
  return {
    code: row.code,
    name: row.name,
    priceCents: row.price_cents,
    priceSuffix: row.price_suffix,
    description: row.description,
    featured: row.featured,
    monthlyAiTokens: row.monthly_ai_tokens,
    dailyQuestions: row.daily_questions,
    maxActiveObjectives: row.max_active_objectives,
    features: row.features,
  };
}
