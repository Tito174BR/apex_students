import type { AccountRole } from './auth-repository.js';
import type { Confidence, TopicProgress } from '../study/topic-progress.js';
import type { SessionRecord } from '../study/progress-summary.js';

export interface StudyTopic {
  id: string;
  topic: string;
  disciplineId: string;
  discipline: string;
  unitOrder: number;
  topicOrder: number;
  /** BR-CONTENT-012: aposta do programa, não confirmada no edital. */
  possible?: true;
}

/** Assunto do programa do objetivo, marcado se o aluno escolheu estudar (BR-STUDY-012). */
export interface StudyTopicChoice extends StudyTopic {
  selected: boolean;
}

export interface StoredTopicProgress extends TopicProgress {
  version: number;
}

export interface CompleteSessionInput {
  idempotencyKey: string;
  studentObjectiveId?: string;
  topicId: string;
  completedAt: string;
  minutes: number;
  correct: number;
  total: number;
  guessed: number;
  confidence: Confidence;
}

export type SaveSessionResult =
  | { kind: 'SAVED'; progress: StoredTopicProgress }
  | { kind: 'EXISTING'; progress: StoredTopicProgress }
  | { kind: 'CONFLICT' };

export interface StudentLearningRepository {
  listStudyTopics(
    userId: string,
    role: AccountRole,
    studentObjectiveId?: string,
  ): Promise<{ studentObjectiveId: string | null; topics: StudyTopic[] }>;
  listTopicChoices(
    userId: string,
    role: AccountRole,
    studentObjectiveId?: string,
  ): Promise<{
    studentObjectiveId: string | null;
    topics: StudyTopicChoice[];
  }>;
  saveExcludedTopics(
    userId: string,
    role: AccountRole,
    studentObjectiveId: string,
    excludedTopicIds: readonly string[],
  ): Promise<void>;
  listProgress(
    userId: string,
    role: AccountRole,
    topicIds?: readonly string[],
  ): Promise<StoredTopicProgress[]>;
  findProgress(
    userId: string,
    role: AccountRole,
    topicId: string,
  ): Promise<StoredTopicProgress | null>;
  saveSessionOutcome(
    userId: string,
    role: AccountRole,
    expectedVersion: number,
    progress: TopicProgress,
    input: CompleteSessionInput,
  ): Promise<SaveSessionResult>;
  listSessionRecords(
    userId: string,
    role: AccountRole,
    studentObjectiveId?: string,
  ): Promise<SessionRecord[]>;
}

export const STUDENT_LEARNING_REPOSITORY = Symbol(
  'STUDENT_LEARNING_REPOSITORY',
);
