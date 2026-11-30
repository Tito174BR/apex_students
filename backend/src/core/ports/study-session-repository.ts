import type { AccountRole } from './auth-repository.js';

export type StudySessionStatus =
  'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ABANDONED' | 'ARCHIVED';

export interface StoredStudySession {
  id: string;
  topicId: string;
  studentObjectiveId: string;
  status: StudySessionStatus;
  startedAt: string;
  endedAt: string | null;
  lastActivityAt: string;
  version: number;
  planSnapshot: Record<string, unknown>;
  state: Record<string, unknown>;
  elapsedSeconds: number;
  correctAnswers: number;
  totalQuestions: number;
  guessedAnswers: number;
  checkpointSequence: number | null;
}

export interface StartStudySessionInput {
  topicId: string;
  studentObjectiveId?: string;
  planSnapshot: Record<string, unknown>;
  state: Record<string, unknown>;
  elapsedSeconds: number;
  correctAnswers: number;
  totalQuestions: number;
  guessedAnswers: number;
}

export interface StudySessionCheckpointInput {
  sessionId: string;
  expectedVersion: number;
  state: Record<string, unknown>;
  elapsedSeconds: number;
  correctAnswers: number;
  totalQuestions: number;
  guessedAnswers: number;
}

export interface StudySessionRepository {
  findActive(
    userId: string,
    role: AccountRole,
  ): Promise<StoredStudySession | null>;
  start(
    userId: string,
    role: AccountRole,
    input: StartStudySessionInput,
  ): Promise<StoredStudySession>;
  checkpoint(
    userId: string,
    role: AccountRole,
    input: StudySessionCheckpointInput,
  ): Promise<StoredStudySession | null>;
  transition(
    userId: string,
    role: AccountRole,
    sessionId: string,
    from: StudySessionStatus,
    to: StudySessionStatus,
    expectedVersion: number,
  ): Promise<StoredStudySession | null>;
}

export const STUDY_SESSION_REPOSITORY = Symbol('STUDY_SESSION_REPOSITORY');
