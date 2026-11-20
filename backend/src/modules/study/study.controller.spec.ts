import { HttpException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import { StudyController } from './study.controller.js';
import { StudyDecisionRepository } from './study-decision.repository.js';
import { MisconceptionRepository } from './misconception.repository.js';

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

  it('persists only an explicitly confirmed hypothesis for the authenticated student', async () => {
    const confirm = vi.fn().mockResolvedValue({
      id: '00000000-0000-4000-8000-000000000004',
      status: 'CONFIRMED',
    });
    const misconceptions = {
      available: true,
      confirm,
    } as unknown as MisconceptionRepository;
    const auth = {
      available: true,
      findByToken: vi.fn().mockResolvedValue({ user: { id: 'student-1' } }),
    } as unknown as AuthContextRepository;
    const controller = new StudyController(null, auth, misconceptions);

    await controller.confirmMisconception(
      {
        conceptId: '00000000-0000-4000-8000-000000000003',
        description: '  Confunde numerador e denominador.  ',
        confidence: 0.8,
      },
      { headers: { cookie: 'apex_session=token' } } as never,
    );

    expect(confirm).toHaveBeenCalledWith('student-1', {
      conceptId: '00000000-0000-4000-8000-000000000003',
      description: 'Confunde numerador e denominador.',
      confidence: 0.8,
    });
  });

  it('does not leak database errors when confirming a hypothesis', async () => {
    const confirm = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error('violates foreign key constraint'), {
          code: '23503',
        }),
      )
      .mockRejectedValueOnce(new Error('connection terminated'));
    const misconceptions = {
      available: true,
      confirm,
    } as unknown as MisconceptionRepository;
    const auth = {
      available: true,
      findByToken: vi.fn().mockResolvedValue({ user: { id: 'student-1' } }),
    } as unknown as AuthContextRepository;
    const controller = new StudyController(null, auth, misconceptions);
    const confirmRequest = () =>
      controller.confirmMisconception(
        {
          conceptId: '00000000-0000-4000-8000-000000000003',
          description: 'Confunde numerador e denominador.',
          confidence: 0.8,
        },
        { headers: { cookie: 'apex_session=token' } } as never,
      );

    await expect(confirmRequest()).rejects.toBeInstanceOf(NotFoundException);
    await expect(confirmRequest()).rejects.not.toBeInstanceOf(HttpException);
  });
});
