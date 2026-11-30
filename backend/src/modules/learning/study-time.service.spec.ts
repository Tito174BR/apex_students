import { describe, expect, it } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { StudyTimeRepository } from '../../core/ports/study-time-repository.js';
import type { StudyTimeState } from '../../core/study/study-time.js';
import { StudyTimeService } from './study-time.service.js';

const student = { id: 'u1', role: 'STUDENT', plan: 'free' } as AuthAccount;

function memory(): StudyTimeRepository {
  let state: StudyTimeState | null = null;
  return {
    get: async () => state,
    update: async (_u, _r, next) => (state = next(state)),
  };
}

describe('StudyTimeService (BR-STUDY-011)', () => {
  it('soma pulsos, bloqueia no limite e para de somar', async () => {
    let now = new Date('2026-11-12T12:00:00Z');
    const service = new StudyTimeService(memory(), () => now);
    for (let i = 0; i < 90; i++) {
      now = new Date(now.getTime() + 60_000);
      await service.heartbeat(student, 60);
    }
    const status = await service.status(student);
    expect(status).toMatchObject({
      usedSeconds: 5400,
      blocked: true,
      remainingSeconds: 0,
    });
    now = new Date(now.getTime() + 60_000);
    expect((await service.heartbeat(student, 60)).usedSeconds).toBe(5400);
    await expect(service.assertCanStudy(student)).rejects.toMatchObject({
      status: 429,
    });
    // 3 horas depois, recarregou.
    now = new Date(now.getTime() + 3 * 60 * 60 * 1000);
    await expect(service.assertCanStudy(student)).resolves.toMatchObject({
      usedSeconds: 0,
    });
  });

  it('sem banco não limita', async () => {
    await expect(
      new StudyTimeService(null).assertCanStudy(student),
    ).resolves.toMatchObject({
      blocked: false,
    });
  });
});
