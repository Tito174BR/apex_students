import { describe, expect, it, vi } from 'vitest';
import type { AuthRepository } from '../../core/ports/auth-repository.js';
import { AuthSessionMaintenance } from './auth-session-maintenance.js';

describe('AuthSessionMaintenance', () => {
  it('purga sessões antigas com retenção de sete dias', async () => {
    const purgeExpiredSessions = vi.fn().mockResolvedValue(3);
    const maintenance = new AuthSessionMaintenance({
      purgeExpiredSessions,
    } as unknown as AuthRepository);

    await expect(maintenance.cleanup()).resolves.toBe(3);
    expect(purgeExpiredSessions).toHaveBeenCalledWith(7);
  });

  it('sem banco ou com falha não impede a aplicação de subir', async () => {
    await expect(new AuthSessionMaintenance(null).cleanup()).resolves.toBe(0);
    const maintenance = new AuthSessionMaintenance({
      purgeExpiredSessions: vi.fn().mockRejectedValue(new Error('db down')),
    } as unknown as AuthRepository);
    await expect(maintenance.cleanup()).resolves.toBe(0);
  });
});
