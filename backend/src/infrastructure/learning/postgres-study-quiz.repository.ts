import type { AccountRole } from '../../core/ports/auth-repository.js';
import type {
  StudyQuizRecord,
  StudyQuizRepository,
} from '../../core/ports/study-quiz-repository.js';
import type { LessonPage, StudyQuestion } from '../../core/study/study-quiz.js';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

interface Row {
  id: string;
  topic_id: string;
  topic_title: string;
  questions: StudyQuestion[];
  answers: Record<string, string> | null;
  lesson: string | null;
  lesson_pages: LessonPage[] | null;
  checks: StudyQuestion[] | null;
  check_answers: Record<string, string> | null;
}

const COLUMNS = `id, topic_id, topic_title, questions, answers, lesson, lesson_pages, checks, check_answers`;

function record(row: Row): StudyQuizRecord {
  return {
    id: row.id,
    topicId: row.topic_id,
    topicTitle: row.topic_title,
    questions: row.questions,
    answers: row.answers,
    lesson: row.lesson,
    lessonPages: row.lesson_pages,
    checks: row.checks,
    checkAnswers: row.check_answers,
  };
}

export class PostgresStudyQuizRepository implements StudyQuizRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  create(
    userId: string,
    role: AccountRole,
    input: {
      topicId: string;
      topicTitle: string;
      questions: StudyQuestion[];
      lessonPages?: LessonPage[];
      checks?: StudyQuestion[];
    },
  ): Promise<string> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<{ id: string }>(
        `INSERT INTO learning.study_quizzes
           (user_id, topic_id, topic_title, questions, lesson_pages, checks)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb) RETURNING id`,
        [
          userId,
          input.topicId,
          input.topicTitle,
          JSON.stringify(input.questions),
          input.lessonPages ? JSON.stringify(input.lessonPages) : null,
          input.checks ? JSON.stringify(input.checks) : null,
        ],
      );
      return result.rows[0]!.id;
    });
  }

  recentPromptsForTopic(
    userId: string,
    role: AccountRole,
    topicId: string,
    quizzes: number,
  ): Promise<string[]> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<{ questions: StudyQuestion[] }>(
        `SELECT questions FROM learning.study_quizzes
          WHERE user_id = $1 AND topic_id = $2
          ORDER BY created_at DESC LIMIT $3`,
        [userId, topicId, quizzes],
      );
      return result.rows.flatMap((row) => row.questions.map((q) => q.prompt));
    });
  }

  find(
    userId: string,
    role: AccountRole,
    id: string,
  ): Promise<StudyQuizRecord | null> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query<Row>(
        `SELECT ${COLUMNS} FROM learning.study_quizzes WHERE id = $1 AND user_id = $2`,
        [id, userId],
      );
      return result.rows[0] ? record(result.rows[0]) : null;
    });
  }

  saveAnswers(
    userId: string,
    role: AccountRole,
    id: string,
    answers: Record<string, string>,
  ): Promise<boolean> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query(
        `UPDATE learning.study_quizzes SET answers = $3::jsonb, answered_at = now()
          WHERE id = $1 AND user_id = $2 AND answers IS NULL`,
        [id, userId, JSON.stringify(answers)],
      );
      return (result.rowCount ?? 0) > 0;
    });
  }

  saveLessonPages(
    userId: string,
    role: AccountRole,
    id: string,
    input: { pages: LessonPage[]; checks: StudyQuestion[] },
  ): Promise<void> {
    return this.database.runAsUser(userId, role, async (client) => {
      await client.query(
        `UPDATE learning.study_quizzes SET lesson_pages = $3::jsonb, checks = $4::jsonb
          WHERE id = $1 AND user_id = $2 AND lesson_pages IS NULL`,
        [id, userId, JSON.stringify(input.pages), JSON.stringify(input.checks)],
      );
    });
  }

  saveCheckAnswers(
    userId: string,
    role: AccountRole,
    id: string,
    answers: Record<string, string>,
  ): Promise<boolean> {
    return this.database.runAsUser(userId, role, async (client) => {
      const result = await client.query(
        `UPDATE learning.study_quizzes SET check_answers = $3::jsonb
          WHERE id = $1 AND user_id = $2 AND checks IS NOT NULL AND check_answers IS NULL`,
        [id, userId, JSON.stringify(answers)],
      );
      return (result.rowCount ?? 0) > 0;
    });
  }

  saveLesson(
    userId: string,
    role: AccountRole,
    id: string,
    lesson: string,
  ): Promise<void> {
    return this.database.runAsUser(userId, role, async (client) => {
      await client.query(
        `UPDATE learning.study_quizzes SET lesson = $3 WHERE id = $1 AND user_id = $2`,
        [id, userId, lesson.slice(0, 20_000)],
      );
    });
  }
}
