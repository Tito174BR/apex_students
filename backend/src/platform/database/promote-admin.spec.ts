import { describe, expect, it, vi } from 'vitest';
import { setAdminRole } from './promote-admin.js';

describe('admin:promote', () => {
  it('assume o papel SERVICE antes de procurar a conta (senão a RLS esconde todas)', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 'u1', email: 'ana@exemplo.com', role: 'ADMIN' },
      ])
      .mockResolvedValueOnce([]);
    const sequelize = {
      query,
      transaction: (work: (t: object) => Promise<unknown>) => work({}),
    };
    await expect(
      setAdminRole(sequelize as never, 'Ana@Exemplo.com', true),
    ).resolves.toMatchObject({ role: 'ADMIN' });
    expect(query.mock.calls[0]![0]).toContain("'SERVICE'");
    expect(query.mock.calls[1]![1].bind).toEqual(['ana@exemplo.com', 'ADMIN']);
  });
});
