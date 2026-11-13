import { describe, expect, it, vi } from 'vitest';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import { SessionController } from './session.controller.js';
import { SessionRepository } from './session.repository.js';

describe('SessionController', () => {
  const start = vi.fn().mockResolvedValue({ id: 'session-1' });
  const checkpoint = vi.fn().mockResolvedValue({ sequence: 1 });
  const recordAttempt = vi.fn().mockResolvedValue({
    id: 'attempt-1',
    conceptState: { conceptId: 'concept-1', evidenceCount: 1 },
  });
  const createActivity = vi.fn().mockResolvedValue({ id: 'activity-1' });
  const generateNextActivity = vi.fn().mockResolvedValue({
    activity: { id: 'activity-2' },
    decision: { activity: 'PRACTICE' },
  });
  const generateNextActivityFromState = vi.fn().mockResolvedValue({
    activity: { id: 'activity-3' },
    decision: { activity: 'REVIEW' },
  });
  const sessions = {
    available: true,
    start,
    findActive: vi.fn().mockResolvedValue(null),
    checkpoint,
    recordAttempt,
    createActivity,
    generateNextActivity,
    generateNextActivityFromState,
    transition: vi.fn().mockResolvedValue({ status: 'PAUSED' }),
  } as unknown as SessionRepository;
  const auth = {
    available: true,
    findByToken: vi.fn().mockResolvedValue({ user: { id: 'student-1' } }),
  } as unknown as AuthContextRepository;
  const enqueue = vi.fn().mockResolvedValue({ jobId: 'job-1' });
  const jobs = {
    enqueue,
  } as unknown as import('../../core/ports/job-queue.js').JobQueue;
  const controller = new SessionController(sessions, auth, jobs);
  const request = {
    headers: { cookie: 'other=value; apex_session=token' },
  } as never;

  it('starts a persisted session for the authenticated student', async () => {
    await expect(
      controller.start({ objectiveId: 'objective-1' }, request),
    ).resolves.toEqual({
      id: 'session-1',
    });
    expect(start).toHaveBeenCalledWith('student-1', 'objective-1');
  });

  it('persists a checkpoint state', async () => {
    await controller.checkpoint('session-1', { state: { step: 2 } }, request);
    expect(checkpoint).toHaveBeenCalledWith('student-1', 'session-1', {
      step: 2,
    });
  });

  it('records an attempt and updates the concept state', async () => {
    await controller.attempt(
      'session-1',
      'activity-1',
      { answer: { option: 'A' }, correct: true, score: 1 },
      request,
    );
    expect(recordAttempt).toHaveBeenCalledWith(
      'student-1',
      'session-1',
      'activity-1',
      { answer: { option: 'A' }, correct: true, score: 1 },
    );
  });

  it('creates a persisted activity for the authenticated session', async () => {
    await controller.createActivity(
      'session-1',
      {
        type: 'PRACTICE',
        policy: 'KAIRYA_STUDY_V1',
        reason: 'Prática orientada',
      },
      request,
    );
    expect(createActivity).toHaveBeenCalledWith('student-1', 'session-1', {
      type: 'PRACTICE',
      policy: 'KAIRYA_STUDY_V1',
      reason: 'Prática orientada',
      confidence: undefined,
      conceptId: null,
      payload: undefined,
    });
  });

  it('generates the next activity from study signals', async () => {
    await controller.nextActivity(
      'session-1',
      {
        mastery: 0.5,
        retention: 0.5,
        prerequisiteMastery: 0.8,
        misconceptionCount: 0,
        reviewDue: false,
        conceptId: 'concept-1',
      },
      request,
    );
    expect(generateNextActivity).toHaveBeenCalledWith(
      'student-1',
      'session-1',
      {
        mastery: 0.5,
        retention: 0.5,
        prerequisiteMastery: 0.8,
        misconceptionCount: 0,
        reviewDue: false,
      },
      'concept-1',
    );
  });

  it('derives the next activity from persisted study state when no signals are sent', async () => {
    await controller.nextActivity('session-1', {}, request);

    expect(generateNextActivityFromState).toHaveBeenCalledWith(
      'student-1',
      'session-1',
    );
  });

  it('queues persisted study state evaluation', async () => {
    await expect(
      controller.queueNextActivity('session-1', request),
    ).resolves.toEqual({ jobId: 'job-1', sessionId: 'session-1' });
    expect(enqueue).toHaveBeenCalledWith(
      'STUDY_ACTIVITY_GENERATE',
      { studentId: 'student-1', sessionId: 'session-1' },
      { idempotencyKey: 'study-next:session-1' },
    );
  });
});
