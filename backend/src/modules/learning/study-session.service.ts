import { Injectable } from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import {
  type StartStudySessionInput,
  type StoredStudySession,
  type StudySessionCheckpointInput,
  type StudySessionRepository,
  type StudySessionStatus,
} from '../../core/ports/study-session-repository.js';
import { validateSessionTransition } from '../../core/session/session-state.js';

export class StudySessionError extends Error {
  constructor(
    public readonly code: 'UNAVAILABLE' | 'CONFLICT' | 'INVALID_TRANSITION',
    message: string,
  ) {
    super(message);
  }
}

@Injectable()
export class StudySessionService {
  constructor(private readonly repository: StudySessionRepository | null) {}

  active(account: AuthAccount): Promise<StoredStudySession | null> {
    return this.required().findActive(account.id, account.role);
  }

  start(account: AuthAccount, input: StartStudySessionInput) {
    return this.required().start(account.id, account.role, input);
  }

  async checkpoint(account: AuthAccount, input: StudySessionCheckpointInput) {
    const session = await this.required().checkpoint(
      account.id,
      account.role,
      input,
    );
    if (!session) {
      throw new StudySessionError(
        'CONFLICT',
        'A sessão foi alterada em outro dispositivo ou não está mais ativa.',
      );
    }
    return session;
  }

  async transition(
    account: AuthAccount,
    sessionId: string,
    from: StudySessionStatus,
    to: StudySessionStatus,
    expectedVersion: number,
  ) {
    if (!validateSessionTransition(from, to).allowed) {
      throw new StudySessionError(
        'INVALID_TRANSITION',
        `Não é possível mudar uma sessão de ${from} para ${to}.`,
      );
    }
    const session = await this.required().transition(
      account.id,
      account.role,
      sessionId,
      from,
      to,
      expectedVersion,
    );
    if (!session) {
      throw new StudySessionError(
        'CONFLICT',
        'A sessão foi alterada em outro dispositivo ou não está nesse estado.',
      );
    }
    return session;
  }

  private required(): StudySessionRepository {
    if (!this.repository) {
      throw new StudySessionError(
        'UNAVAILABLE',
        'Persistência de sessões de estudo indisponível.',
      );
    }
    return this.repository;
  }
}
