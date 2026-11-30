import { describe, expect, it, vi } from 'vitest';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresCognitionRepository } from './postgres-cognition.repository.js';

const account = { id: '00000000-0000-4000-8000-000000000001', role: 'STUDENT' };
const input = {
  conceptId: '00000000-0000-4000-8000-000000000003',
  description: 'Confunde numerador e denominador.',
  confidence: 0.8,
};
const row = {
  id: 'misconception-1',
  concept_id: input.conceptId,
  description: input.description,
  status: 'CONFIRMED',
  evidence_count: 1,
  confidence: '0.8',
  created_at: new Date('2026-11-20T10:00:00.000Z'),
  updated_at: '2026-11-20T10:00:00.000Z',
};

function context(query: ReturnType<typeof vi.fn>) {
  const runAsUser = vi.fn((_u, _r, op) => op({ query }));
  return { runAsUser, db: { runAsUser } as unknown as RlsDatabaseContext };
}

describe('PostgresCognitionRepository', () => {
  it('grava o equívoco como o próprio aluno, sob RLS', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [row], rowCount: 1 });
    const ctx = context(query);

    const result = await new PostgresCognitionRepository(
      ctx.db,
    ).confirmMisconception(account, input);

    expect(ctx.runAsUser).toHaveBeenCalledWith(
      account.id,
      'STUDENT',
      expect.any(Function),
    );
    expect(result).toMatchObject({
      status: 'CONFIRMED',
      evidenceCount: 1,
      confidence: 0.8,
      createdAt: '2026-11-20T10:00:00.000Z',
    });
    expect(query.mock.calls[1]?.[0]).toContain(
      'INSERT INTO cognition.misconceptions',
    );
    expect(query.mock.calls[1]?.[1]).toEqual([
      account.id,
      input.conceptId,
      input.description,
      0.8,
    ]);
  });

  it('conceito inexistente (FK, embrulhada pelo Sequelize) vira null', async () => {
    const fk = Object.assign(new Error('fk'), { parent: { code: '23503' } });
    const ctx = context(vi.fn().mockRejectedValue(fk));
    await expect(
      new PostgresCognitionRepository(ctx.db).confirmMisconception(
        account,
        input,
      ),
    ).resolves.toBeNull();
  });

  it('outros erros de banco sobem', async () => {
    const ctx = context(
      vi.fn().mockRejectedValue(new Error('connection terminated')),
    );
    await expect(
      new PostgresCognitionRepository(ctx.db).confirmMisconception(
        account,
        input,
      ),
    ).rejects.toThrow('connection terminated');
  });

  it('não grava decisão em sessão que não é do aluno', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
    const ctx = context(query);
    await expect(
      new PostgresCognitionRepository(ctx.db).recordDecision(
        account,
        '00000000-0000-4000-8000-000000000002',
        {
          mastery: 0.5,
          retention: 0.5,
          prerequisiteMastery: 0.5,
          misconceptionCount: 0,
          reviewDue: false,
        },
        {} as never,
      ),
    ).resolves.toBeNull();
    expect(query).toHaveBeenCalledTimes(1);
  });
});
