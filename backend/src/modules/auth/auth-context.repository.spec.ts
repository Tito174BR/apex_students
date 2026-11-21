import type { Pool } from 'pg';
import { AuthContextRepository } from './auth-context.repository.js';

function fakePool(previous: { id: string; email_verified_at: Date | null }[]) {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('SELECT id, email_verified_at')) return { rows: previous };
    if (sql.includes('INSERT INTO identity.users'))
      return { rows: [{ id: 'u1', email: 'ana@gmail.com', role: 'STUDENT' }] };
    if (sql.includes('FROM identity.student_profiles')) return { rows: [] };
    return { rows: [] };
  });
  const pool = {
    connect: vi.fn().mockResolvedValue({ query, release: vi.fn() }),
  } as unknown as Pool;
  return { pool, query };
}

const googleIdentity = {
  subject: 'g-1',
  email: 'ana@gmail.com',
  emailVerified: true,
};

describe('AuthContextRepository.loginWithGoogle', () => {
  it('drops the password and sessions of an unverified account taken over by the verified owner', async () => {
    const { pool, query } = fakePool([{ id: 'u1', email_verified_at: null }]);

    await new AuthContextRepository(pool).loginWithGoogle(googleIdentity, {});

    const sqls = query.mock.calls.map(([sql]) => sql);
    const clear = sqls.findIndex((sql) => sql.includes('password_hash = NULL'));
    const revoke = sqls.findIndex((sql) =>
      sql.includes('UPDATE identity.auth_sessions SET revoked_at'),
    );
    const newSession = sqls.findIndex((sql) =>
      sql.includes('INSERT INTO identity.auth_sessions'),
    );
    expect(clear).toBeGreaterThan(-1);
    expect(revoke).toBeGreaterThan(-1);
    expect(revoke).toBeLessThan(newSession);
  });

  it('keeps an already verified account untouched', async () => {
    const { pool, query } = fakePool([
      { id: 'u1', email_verified_at: new Date('2026-11-01T00:00:00Z') },
    ]);

    await new AuthContextRepository(pool).loginWithGoogle(googleIdentity, {});

    const sqls = query.mock.calls.map(([sql]) => sql);
    expect(sqls.some((sql) => sql.includes('password_hash = NULL'))).toBe(
      false,
    );
    expect(
      sqls.some((sql) => sql.includes('UPDATE identity.auth_sessions')),
    ).toBe(false);
  });
});
