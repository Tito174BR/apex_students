import type { AccountRole } from '../../core/ports/auth-repository.js';
import type {
  SharedStudyContent,
  SharedStudyRepository,
} from '../../core/ports/shared-study-repository.js';
import type { LessonPage, StudyQuestion } from '../../core/study/study-quiz.js';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

interface Row {
  topic_key: string;
  questions: StudyQuestion[];
  lesson_pages: LessonPage[] | null;
  checks: StudyQuestion[] | null;
}

export class PostgresSharedStudyRepository implements SharedStudyRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  catalogTopic(
    userId: string,
    role: AccountRole,
    subjectId: string,
    topicId: string,
  ): Promise<{ topic: string; discipline: string } | null> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<{ topic: string; discipline: string }>(
        `SELECT t.name AS topic, s.name AS discipline
           FROM catalog.topics t
           JOIN catalog.subjects s ON s.id = t.subject_id AND s.active
          WHERE t.id = $1 AND s.id = $2 AND t.active`,
        [topicId, subjectId],
      );
      return result.rows[0] ?? null;
    });
  }

  find(
    userId: string,
    role: AccountRole,
    topicKey: string,
  ): Promise<SharedStudyContent | null> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<Row>(
        `SELECT topic_key, questions, checks,
                CASE WHEN lesson_updated_at > now() - interval '30 days' THEN lesson_pages END AS lesson_pages
           FROM learning.shared_study_content WHERE topic_key = $1`,
        [topicKey],
      );
      const row = result.rows[0];
      return row
        ? {
            topicKey: row.topic_key,
            questions: row.questions,
            lessonPages: row.lesson_pages,
            checks: row.lesson_pages ? row.checks : null,
          }
        : null;
    });
  }

  addQuestions(
    userId: string,
    role: AccountRole,
    input: {
      topicKey: string;
      topicTitle: string;
      questions: StudyQuestion[];
      cap: number;
    },
  ): Promise<void> {
    return this.database.runAsUser(userId, role, async (client) => {
      // Com duas contas gerando juntas, o banco só cresce enquanto couber no teto.
      await client.query(
        `INSERT INTO learning.shared_study_content AS c (topic_key, topic_title, questions)
         VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (topic_key) DO UPDATE
           SET questions = c.questions || EXCLUDED.questions, updated_at = now()
         WHERE jsonb_array_length(c.questions) + jsonb_array_length(EXCLUDED.questions) <= $4`,
        [
          input.topicKey,
          input.topicTitle,
          JSON.stringify(input.questions),
          input.cap,
        ],
      );
    });
  }

  saveLesson(
    userId: string,
    role: AccountRole,
    topicKey: string,
    input: { pages: LessonPage[]; checks: StudyQuestion[] },
  ): Promise<void> {
    return this.database.runAsUser(userId, role, async (client) => {
      await client.query(
        `UPDATE learning.shared_study_content
            SET lesson_pages = $2::jsonb, checks = $3::jsonb,
                lesson_updated_at = now(), updated_at = now()
          WHERE topic_key = $1
            AND (lesson_pages IS NULL OR lesson_updated_at < now() - interval '30 days')`,
        [topicKey, JSON.stringify(input.pages), JSON.stringify(input.checks)],
      );
    });
  }
}
