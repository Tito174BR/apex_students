import { describe, expect, it, vi } from 'vitest';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import { StudyController } from './study.controller.js';
import { StudyDecisionRepository } from './study-decision.repository.js';

describe('StudyController', () => {
  it('records the explainable decision for the authenticated student', async () => {
    const record = vi.fn().mockResolvedValue({ id: 'decision-1' });
    const decisions = {
      available: true,
      record,
    } as unknown as StudyDecisionRepository;
    const auth = {
      available: true,
      findByToken: vi.fn().mockResolvedValue({ user: { id: 'student-1' } }),
    } as unknown as AuthContextRepository;
    const controller = new StudyController(decisions, auth);
    const body = {
      sessionId: 'session-1',
      mastery: 0.8,
      retention: 0.4,
      prerequisiteMastery: 0.9,
      misconceptionCount: 0,
      reviewDue: false,
    };

    await expect(
      controller.recordDecision(body, {
        headers: { cookie: 'apex_session=token' },
      } as never),
    ).resolves.toEqual({ id: 'decision-1' });
    expect(record).toHaveBeenCalledWith(
      'student-1',
      'session-1',
      body,
      expect.objectContaining({ activity: 'REVIEW' }),
    );
  });
});
