import type { LessonPage, StudyQuestion } from '../study/study-quiz.js';
import type { AccountRole } from './auth-repository.js';

/** O que já foi gerado para um assunto, compartilhado entre contas (sem identificar quem pediu). */
export interface SharedStudyContent {
  topicKey: string;
  /** Banco de perguntas (cresce até 30); cada questionário usa 8. */
  questions: StudyQuestion[];
  lessonPages: LessonPage[] | null;
  checks: StudyQuestion[] | null;
}

export interface SharedStudyRepository {
  /** Nome e disciplina do assunto no catálogo publicado; `null` se não existe ou está inativo. */
  catalogTopic(
    userId: string,
    role: AccountRole,
    subjectId: string,
    topicId: string,
  ): Promise<{ topic: string; discipline: string } | null>;
  find(
    userId: string,
    role: AccountRole,
    topicKey: string,
  ): Promise<SharedStudyContent | null>;
  /** Acrescenta perguntas ao banco do assunto (cria o banco se não existe), até `cap` no total. */
  addQuestions(
    userId: string,
    role: AccountRole,
    input: {
      topicKey: string;
      topicTitle: string;
      questions: StudyQuestion[];
      cap: number;
    },
  ): Promise<void>;
  /** Grava a aula se o assunto ainda não tem ou se a que existe tem mais de 30 dias. */
  saveLesson(
    userId: string,
    role: AccountRole,
    topicKey: string,
    input: { pages: LessonPage[]; checks: StudyQuestion[] },
  ): Promise<void>;
}

export const SHARED_STUDY_REPOSITORY = Symbol('SHARED_STUDY_REPOSITORY');
