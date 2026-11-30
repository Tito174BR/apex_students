import type { LessonPage, StudyQuestion } from '../study/study-quiz.js';
import type { AccountRole } from './auth-repository.js';

export interface StudyQuizRecord {
  id: string;
  topicId: string;
  topicTitle: string;
  questions: StudyQuestion[];
  /** `null` até o aluno enviar as respostas. */
  answers: Record<string, string> | null;
  /** Aula antiga, de um texto só (sessões anteriores à aula em páginas). */
  lesson: string | null;
  /** Aula em páginas, na ordem em que a IA escreveu; `null` até ser gerada. */
  lessonPages: LessonPage[] | null;
  /** Perguntas de verificação do fim da aula, com gabarito. */
  checks: StudyQuestion[] | null;
  checkAnswers: Record<string, string> | null;
}

export interface StudyQuizRepository {
  create(
    userId: string,
    role: AccountRole,
    input: {
      topicId: string;
      topicTitle: string;
      questions: StudyQuestion[];
      /** Quando o assunto já tem aula compartilhada, ela acompanha o questionário. */
      lessonPages?: LessonPage[];
      checks?: StudyQuestion[];
    },
  ): Promise<string>;
  /** Enunciados dos últimos questionários do assunto da conta: o próximo sorteio evita repeti-los. */
  recentPromptsForTopic(
    userId: string,
    role: AccountRole,
    topicId: string,
    quizzes: number,
  ): Promise<string[]>;
  find(
    userId: string,
    role: AccountRole,
    id: string,
  ): Promise<StudyQuizRecord | null>;
  /** Grava as respostas uma vez só; `false` se já tinham sido enviadas. */
  saveAnswers(
    userId: string,
    role: AccountRole,
    id: string,
    answers: Record<string, string>,
  ): Promise<boolean>;
  saveLessonPages(
    userId: string,
    role: AccountRole,
    id: string,
    input: { pages: LessonPage[]; checks: StudyQuestion[] },
  ): Promise<void>;
  /** Grava as respostas da verificação uma vez só; `false` se já tinham sido enviadas. */
  saveCheckAnswers(
    userId: string,
    role: AccountRole,
    id: string,
    answers: Record<string, string>,
  ): Promise<boolean>;
  saveLesson(
    userId: string,
    role: AccountRole,
    id: string,
    lesson: string,
  ): Promise<void>;
}

export const STUDY_QUIZ_REPOSITORY = Symbol('STUDY_QUIZ_REPOSITORY');
