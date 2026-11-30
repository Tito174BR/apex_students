import type { StudyTimeState } from '../study/study-time.js';
import type { AccountRole } from './auth-repository.js';

export interface StudyTimeRepository {
  get(userId: string, role: AccountRole): Promise<StudyTimeState | null>;
  /** Lê com trava, aplica `next` e grava, na mesma transação (pulsos simultâneos não se perdem). */
  update(
    userId: string,
    role: AccountRole,
    next: (current: StudyTimeState | null) => StudyTimeState,
  ): Promise<StudyTimeState>;
}

export const STUDY_TIME_REPOSITORY = Symbol('STUDY_TIME_REPOSITORY');
