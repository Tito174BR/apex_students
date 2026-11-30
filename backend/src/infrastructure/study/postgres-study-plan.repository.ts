import type { AccountRole } from '../../core/ports/auth-repository.js';
import type {
  StoredStudyPlan,
  StudyPlanRepository,
} from '../../core/ports/study-plan-repository.js';
import type { StudyPlan } from '../../core/study/study-plan.js';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

type Row = { plan: StudyPlan; updated_at: Date | string };

const toStored = (row: Row): StoredStudyPlan => ({
  plan: row.plan,
  updatedAt:
    row.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : String(row.updated_at),
});

export class PostgresStudyPlanRepository implements StudyPlanRepository {
  constructor(private readonly db: RlsDatabaseContext) {}

  find(account: { id: string; role: string }): Promise<StoredStudyPlan | null> {
    return this.db.runAsUser(
      account.id,
      account.role as AccountRole,
      async (client) => {
        const result = await client.query<Row>(
          'SELECT plan, updated_at FROM learning.study_plans WHERE user_id = $1',
          [account.id],
        );
        return result.rows[0] ? toStored(result.rows[0]) : null;
      },
    );
  }

  save(
    account: { id: string; role: string },
    plan: StudyPlan,
  ): Promise<StoredStudyPlan> {
    return this.db.runAsUser(
      account.id,
      account.role as AccountRole,
      async (client) => {
        const result = await client.query<Row>(
          `INSERT INTO learning.study_plans (user_id, plan) VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET plan = EXCLUDED.plan
         RETURNING plan, updated_at`,
          [account.id, JSON.stringify(plan)],
        );
        // Objetivo que saiu do plano deixa de ser o objetivo de estudo da conta (BR-STUDY-011).
        // O histórico (sessões, progresso) fica; só o vínculo é desativado, e o próximo
        // acesso liga o objetivo que ficou no plano.
        await client.query(
          `UPDATE learning.student_objectives so
              SET active = false
            WHERE so.student_id = $1 AND so.active
              AND NOT EXISTS (
                SELECT 1
                  FROM learning.objectives ob
                  JOIN catalog.programs p ON p.id = ob.program_id
                  JOIN jsonb_array_elements($2::jsonb -> 'objectives') AS item(o)
                    ON coalesce((item.o ->> 'configured')::boolean, false)
                   AND p.goal = item.o ->> 'goal'
                   AND (p.code = upper(item.o ->> 'focusId')
                        OR (item.o ->> 'focusId' IS NULL AND p.is_default))
                 WHERE ob.id = so.objective_id)`,
          [account.id, JSON.stringify(plan)],
        );
        return toStored(result.rows[0]!);
      },
    );
  }
}
