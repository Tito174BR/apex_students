import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type {
  StoredStudySession,
  StudySessionRepository,
} from '../../core/ports/study-session-repository.js';
import { StudySessionService } from './study-session.service.js';

const account = {
  id: '00000000-0000-4000-8000-000000000001',
  role: 'STUDENT',
} as AuthAccount;
const session: StoredStudySession = {
  id: '00000000-0000-4000-8000-000000000002',
  topicId: '00000000-0000-4000-8000-000000000003',
  studentObjectiveId: '00000000-0000-4000-8000-000000000004',
  status: 'ACTIVE',
  startedAt: '2026-11-24T10:00:00.000Z',
  endedAt: null,
  lastActivityAt: '2026-11-24T10:00:00.000Z',
  version: 1,
  planSnapshot: {},
  state: {},
  elapsedSeconds: 0,
  correctAnswers: 0,
  totalQuestions: 0,
  guessedAnswers: 0,
  checkpointSequence: null,
};

function repository(): StudySessionRepository {
  return {
    findActive: vi.fn().mockResolvedValue(session),
    start: vi.fn().mockResolvedValue(session),
    checkpoint: vi.fn().mockResolvedValue({ ...session, version: 2 }),
    transition: vi
      .fn()
      .mockResolvedValue({ ...session, status: 'PAUSED', version: 2 }),
  };
}

describe('StudySessionService', () => {
  it('persists a checkpoint through the account repository', async () => {
    const repo = repository();
    const service = new StudySessionService(repo);

    await expect(
      service.checkpoint(account, {
        sessionId: session.id,
        expectedVersion: 1,
        state: { stepIndex: 2 },
        elapsedSeconds: 90,
        correctAnswers: 1,
        totalQuestions: 2,
        guessedAnswers: 0,
      }),
    ).resolves.toMatchObject({ version: 2 });
    expect(repo.checkpoint).toHaveBeenCalledWith(
      account.id,
      account.role,
      expect.any(Object),
    );
  });

  it('rejects an invalid state transition before touching the database', async () => {
    const repo = repository();
    const service = new StudySessionService(repo);

    await expect(
      service.transition(account, session.id, 'COMPLETED', 'ACTIVE', 1),
    ).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    expect(repo.transition).not.toHaveBeenCalled();
  });

  it('turns an optimistic-lock miss into a conflict', async () => {
    const repo = repository();
    vi.mocked(repo.checkpoint).mockResolvedValue(null);
    const service = new StudySessionService(repo);

    await expect(
      service.checkpoint(account, {
        sessionId: session.id,
        expectedVersion: 1,
        state: {},
        elapsedSeconds: 0,
        correctAnswers: 0,
        totalQuestions: 0,
        guessedAnswers: 0,
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});
