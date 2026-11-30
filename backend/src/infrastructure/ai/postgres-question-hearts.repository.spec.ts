import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { HEART_RULES } from '../../core/subscription/question-hearts.js';
import { PostgresQuestionHeartsRepository } from './postgres-question-hearts.repository.js';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

const USER = '00000000-0000-4000-8000-000000000001';
const now = new Date('2026-10-24T12:00:00Z');

function context(stored: { hearts: number; updated_at: string } | null) {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('SELECT hearts')) {
      return { rows: stored ? [stored] : [], rowCount: stored ? 1 : 0 };
    }
    return { rows: [], rowCount: 1 };
  });
  const runAsUser = vi.fn((_u, _r, op) => op({ query }));
  return {
    query,
    runAsUser,
    database: { runAsUser } as unknown as RlsDatabaseContext,
  };
}

describe('PostgresQuestionHeartsRepository', () => {
  it('gasta um coração travando a linha e gravando o novo saldo', async () => {
    const ctx = context({ hearts: 3, updated_at: now.toISOString() });
    const repository = new PostgresQuestionHeartsRepository(ctx.database);

    const result = await repository.spend(USER, 'STUDENT', 'free', now);

    expect(result.ok).toBe(true);
    expect(result.status.hearts).toBe(2);
    const sqls = ctx.query.mock.calls.map(([sql]) => sql as string);
    expect(sqls[0]).toContain('INSERT INTO ai.question_hearts');
    expect(sqls[1]).toContain('FOR UPDATE');
    expect(sqls[2]).toContain('UPDATE ai.question_hearts');
    expect((ctx.query.mock.calls[2] as unknown[])[1]).toEqual([USER, 2, now]);
  });

  it('sem corações não grava nada e informa o próximo', async () => {
    const ctx = context({ hearts: 0, updated_at: now.toISOString() });
    const repository = new PostgresQuestionHeartsRepository(ctx.database);

    const result = await repository.spend(USER, 'STUDENT', 'free', now);

    expect(result.ok).toBe(false);
    expect(result.status.renewsAt).not.toBeNull();
    const sqls = ctx.query.mock.calls.map(([sql]) => sql as string);
    expect(sqls.some((sql) => sql.startsWith('UPDATE'))).toBe(false);
  });

  it('o status não trava a linha e, sem registro, mostra o máximo do plano', async () => {
    const ctx = context(null);
    const repository = new PostgresQuestionHeartsRepository(ctx.database);
    const status = await repository.status(USER, 'STUDENT', 'pro', now);
    expect(status.hearts).toBe(70);
    expect(String(ctx.query.mock.calls[0]?.[0]).includes('FOR UPDATE')).toBe(
      false,
    );
  });

  it('o reembolso devolve um coração', async () => {
    const ctx = context({ hearts: 1, updated_at: now.toISOString() });
    const repository = new PostgresQuestionHeartsRepository(ctx.database);
    const status = await repository.refund(USER, 'STUDENT', 'free', now);
    expect(status.hearts).toBe(2);
  });

  // Regressão: o CHECK da 016 ficou em `hearts <= 10` enquanto os planos subiram para 35/70/120,
  // e o primeiro gasto de quem não tinha registro dava 502. Os testes acima usam banco simulado.
  it('o teto do CHECK na última migration comporta o máximo de todos os planos', () => {
    const directory = new URL(
      '../../platform/database/migrations/',
      import.meta.url,
    );
    const cap = readdirSync(directory)
      .filter((name) => name.endsWith('.sql'))
      .sort()
      .map((name) => readFileSync(new URL(name, directory), 'utf8'))
      .flatMap((sql) => [
        ...sql.matchAll(
          /CHECK\s*\(\s*hearts\s*>=\s*0\s+AND\s+hearts\s*<=\s*(\d+)\s*\)/g,
        ),
      ])
      .map((match) => Number(match[1]))
      .at(-1);
    const maxHearts = Math.max(
      ...Object.values(HEART_RULES).map((rule) => rule.max),
    );
    expect(cap).toBeGreaterThanOrEqual(maxHearts);
  });
});
