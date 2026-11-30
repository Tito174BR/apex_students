import type {
  OnboardingCatalogRepository,
  PublishedProgram,
} from '../../core/ports/onboarding-catalog-repository.js';
import type {
  CourseArea,
  StudyGoalId,
} from '../../core/study/starter-topics.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

interface CatalogRow {
  program_id: string;
  program_code: string;
  program_name: string;
  goal: StudyGoalId;
  level: 'tecnico' | 'superior' | null;
  group_name: string | null;
  area: CourseArea | null;
  is_default: boolean;
  coverage: 'COMPLETE' | 'PARTIAL';
  subject_id: string | null;
  subject_code: string | null;
  subject_name: string | null;
  subject_order: number | null;
  topic_id: string | null;
  topic_code: string | null;
  topic_name: string | null;
  topic_order: number | null;
  topic_possible: boolean | null;
}

export class PostgresOnboardingCatalogRepository implements OnboardingCatalogRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  loadPublishedCatalog(): Promise<PublishedProgram[]> {
    return this.database.runAsService(async (client) => {
      const result = await client.query<CatalogRow>(
        `SELECT
           p.id AS program_id,
           p.code AS program_code,
           p.name AS program_name,
           p.goal,
           p.level,
           p.group_name,
           p.area,
           p.is_default,
           p.coverage,
           s.id AS subject_id,
           s.code AS subject_code,
           s.name AS subject_name,
           ps.subject_order,
           t.id AS topic_id,
           t.code AS topic_code,
           t.name AS topic_name,
           pt.topic_order,
           pt.possible AS topic_possible
         FROM catalog.programs p
         JOIN content.catalog_imports ci
           ON ci.id = p.catalog_import_id AND ci.status = 'APPROVED'
         JOIN content.sources src
           ON src.id = p.source_id AND src.status = 'APPROVED'
         LEFT JOIN catalog.program_subjects ps ON ps.program_id = p.id
         LEFT JOIN catalog.subjects s
           ON s.id = ps.subject_id AND s.active
         LEFT JOIN catalog.program_topics pt ON pt.program_id = p.id
         LEFT JOIN catalog.topics t
           ON t.id = pt.topic_id AND t.subject_id = s.id AND t.active
         WHERE p.active
           AND (
             p.goal NOT IN ('enem', 'vestibular')
             OR EXISTS (
               SELECT 1
               FROM exam.blueprints b
               JOIN content.sources official
                 ON official.id = b.official_source_id
                AND official.status = 'APPROVED'
               WHERE b.id = p.exam_blueprint_id
                 AND b.valid_from <= current_date
                 AND (b.valid_until IS NULL OR b.valid_until >= current_date)
             )
           )
         ORDER BY p.goal, p.name, ps.subject_order, pt.topic_order`,
      );

      const programs = new Map<string, PublishedProgram>();
      for (const row of result.rows) {
        let program = programs.get(row.program_id);
        if (!program) {
          program = {
            id: row.program_id,
            code: row.program_code,
            name: row.program_name,
            goal: row.goal,
            level: row.level,
            group: row.group_name,
            area: row.area,
            isDefault: row.is_default,
            ...(row.coverage === 'PARTIAL' ? { partial: true as const } : {}),
            subjects: [],
          };
          programs.set(row.program_id, program);
        }
        if (!row.subject_id || !row.subject_code || !row.subject_name) continue;
        let subject = program.subjects.find(
          (candidate) => candidate.id === row.subject_id,
        );
        if (!subject) {
          subject = {
            id: row.subject_id,
            code: row.subject_code,
            name: row.subject_name,
            order: row.subject_order ?? 0,
            topics: [],
          };
          program.subjects.push(subject);
        }
        if (
          row.topic_id &&
          row.topic_code &&
          row.topic_name &&
          !subject.topics.some((topic) => topic.id === row.topic_id)
        ) {
          subject.topics.push({
            id: row.topic_id,
            code: row.topic_code,
            name: row.topic_name,
            order: row.topic_order ?? 0,
            ...(row.topic_possible ? { possible: true as const } : {}),
          });
        }
      }
      return [...programs.values()];
    });
  }
}
