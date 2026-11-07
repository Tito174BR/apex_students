import { describe, expect, it, vi } from 'vitest';
import { AuthContextRepository } from '../auth/auth-context.repository.js';
import { SessionController } from './session.controller.js';
import { SessionRepository } from './session.repository.js';

describe('SessionController', () => {
  const start = vi.fn().mockResolvedValue({ id: 'session-1' });
  const checkpoint = vi.fn().mockResolvedValue({ sequence: 1 });
  const sessions = {
    available: true,
    start,
    findActive: vi.fn().mockResolvedValue(null),
    checkpoint,
    transition: vi.fn().mockResolvedValue({ status: 'PAUSED' }),
  } as unknown as SessionRepository;
  const auth = {
    available: true,
    findByToken: vi.fn().mockResolvedValue({ user: { id: 'student-1' } }),
  } as unknown as AuthContextRepository;
  const controller = new SessionController(sessions, auth);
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
});
