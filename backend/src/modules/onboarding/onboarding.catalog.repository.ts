import type { Pool, PoolClient } from 'pg';
import type {
  CatalogOption,
  CourseLevel,
  SubjectTopics,
} from './onboarding.catalog.js';

export type CatalogApprovalStatus = 'DRAFT' | 'APPROVED' | 'ARCHIVED';

export interface CatalogAdminOption {
  kind: string;
  code: string;
  label: string;
  group: string | null;
  goal: string | null;
  level: string | null;
  active: boolean;
  approvalStatus: CatalogApprovalStatus;
  version: number;
}

export class OnboardingCatalogRepository {
  constructor(private readonly pool: Pool | null) {}

  get available(): boolean {
    return this.pool !== null;
  }

  async examTargets(goal: string): Promise<CatalogOption[]> {
    return this.options('EXAM_TARGET', 'goal = $2', [goal]);
  }

  async courses(level?: CourseLevel): Promise<CatalogOption[]> {
    return this.options(
      'COURSE',
      level ? 'level = $2' : 'TRUE',
      level ? [level] : [],
    );
  }

  async concursoGrades(): Promise<CatalogOption[]> {
    return this.options('CONCURSO_GRADE', 'TRUE', []);
  }

  async enemSubjects(): Promise<SubjectTopics[]> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<SubjectTopicRow>(
        `SELECT s.code AS subject_id, s.name AS subject_name,
                t.code AS topic_id, t.name AS topic_name
         FROM catalog.subjects s
         LEFT JOIN catalog.topics t ON t.subject_id = s.id AND t.active
         WHERE s.active
         ORDER BY s.name, t.name`,
      );
      const subjects = new Map<string, SubjectTopics>();
      for (const row of result.rows) {
        const subject = subjects.get(row.subject_id) || {
          id: row.subject_id.toLowerCase(),
          label: row.subject_name,
          topics: [],
        };
        if (row.topic_id && row.topic_name)
          subject.topics.push({
            id: row.topic_id.toLowerCase(),
            label: row.topic_name,
          });
        subjects.set(row.subject_id, subject);
      }
      return [...subjects.values()];
    });
  }

  async listAdminOptions(
    status?: CatalogApprovalStatus,
  ): Promise<CatalogAdminOption[]> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<AdminCatalogRow>(
        `SELECT kind, code, label, group_name, goal, level, active,
                approval_status, version
         FROM catalog.onboarding_options
         WHERE ($1::text IS NULL OR approval_status = $1)
         ORDER BY kind, label`,
        [status ?? null],
      );
      return result.rows.map(toAdminOption);
    });
  }

  async reviewOption(
    kind: string,
    code: string,
    approvalStatus: CatalogApprovalStatus,
  ): Promise<CatalogAdminOption | null> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<AdminCatalogRow>(
        `UPDATE catalog.onboarding_options
         SET approval_status = $3, version = version + 1, updated_at = now()
         WHERE kind = $1 AND code = $2
         RETURNING kind, code, label, group_name, goal, level, active,
                   approval_status, version`,
        [kind, code, approvalStatus],
      );
      return result.rows[0] ? toAdminOption(result.rows[0]) : null;
    });
  }

  private async options(
    kind: string,
    filter: string,
    values: unknown[],
  ): Promise<CatalogOption[]> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<CatalogRow>(
        `SELECT code, label, group_name
         FROM catalog.onboarding_options
         WHERE kind = $1 AND active AND approval_status = 'APPROVED' AND ${filter}
         ORDER BY label`,
        [kind, ...values],
      );
      return result.rows.map((row) => ({
        id: row.code,
        label: row.label,
        ...(row.group_name ? { group: row.group_name } : {}),
      }));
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

interface CatalogRow {
  code: string;
  label: string;
  group_name: string | null;
}

interface AdminCatalogRow extends CatalogRow {
  kind: string;
  goal: string | null;
  level: string | null;
  active: boolean;
  approval_status: CatalogApprovalStatus;
  version: number;
}

interface SubjectTopicRow {
  subject_id: string;
  subject_name: string;
  topic_id: string | null;
  topic_name: string | null;
}

function toAdminOption(row: AdminCatalogRow): CatalogAdminOption {
  return {
    kind: row.kind,
    code: row.code,
    label: row.label,
    group: row.group_name,
    goal: row.goal,
    level: row.level,
    active: row.active,
    approvalStatus: row.approval_status,
    version: row.version,
  };
}
