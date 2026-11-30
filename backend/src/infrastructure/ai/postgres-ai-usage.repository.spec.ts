import { describe, expect, it, vi } from 'vitest';
import { PostgresAiUsageRepository } from './postgres-ai-usage.repository.js';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

const USER = '00000000-0000-4000-8000-000000000001';

function context(rows: unknown[] = []) {
  const query = vi.fn().mockResolvedValue({ rows, rowCount: rows.length });
  const runAsUser = vi.fn((_u, _r, op) => op({ query }));
  const runAsService = vi.fn((op) => op({ query }));
  return {
    query,
    runAsUser,
    runAsService,
    database: { runAsUser, runAsService } as unknown as RlsDatabaseContext,
  };
}

describe('PostgresAiUsageRepository', () => {
  it('soma tokens do mês e perguntas do dia sob o usuário, em horário de São Paulo', async () => {
    const ctx = context([{ tokens: '1234', questions: '3', assists: '2' }]);
    const repository = new PostgresAiUsageRepository(ctx.database);

    await expect(repository.counters(USER, 'STUDENT')).resolves.toEqual({
      tokensThisMonth: 1234,
      questionsToday: 3,
      assistToday: 2,
    });
    expect(ctx.runAsUser).toHaveBeenCalledWith(
      USER,
      'STUDENT',
      expect.any(Function),
    );
    const [sql, bind] = ctx.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('America/Sao_Paulo');
    expect(sql).toContain("operation = 'tutor.chat'");
    expect(sql).toContain("operation = 'learning.assist'");
    expect(sql).toContain('AND success');
    expect(bind).toEqual([USER]);
  });

  it('devolve zero quando não há eventos', async () => {
    const repository = new PostgresAiUsageRepository(context([]).database);
    await expect(repository.counters(USER, 'STUDENT')).resolves.toEqual({
      tokensThisMonth: 0,
      questionsToday: 0,
      assistToday: 0,
    });
  });

  it('registra o evento como serviço, com valores inteiros não negativos', async () => {
    const ctx = context();
    const repository = new PostgresAiUsageRepository(ctx.database);

    await repository.record(USER, {
      provider: 'apex',
      model: 'apex-qwen',
      operation: 'tutor.chat',
      promptTokens: 10.4,
      completionTokens: -3,
      latencyMs: Number.NaN,
    });

    expect(ctx.runAsService).toHaveBeenCalled();
    const [, bind] = ctx.query.mock.calls[0] as [string, unknown[]];
    expect(bind).toEqual([
      USER,
      null,
      'apex',
      'apex-qwen',
      'tutor.chat',
      10,
      0,
      0,
      10,
      null,
    ]);
  });

  it('grava os tokens cobrados pelo multiplicador quando informados', async () => {
    const ctx = context();
    await new PostgresAiUsageRepository(ctx.database).record(USER, {
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
      operation: 'tutor.chat',
      promptTokens: 10,
      completionTokens: 5,
      billedTokens: 30,
      estimatedCostUsd: 0.0000045,
      latencyMs: 1,
    });
    const [sql, bind] = ctx.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('billed_tokens');
    expect(sql).toContain('estimated_cost_usd');
    expect(bind.slice(-2)).toEqual([30, 0.0000045]);
  });

  it('reserva a pergunta atomicamente sob lock por usuário', async () => {
    const ctx = context();
    ctx.query
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({
        rows: [{ tokens: '10', questions: '2', assists: '0' }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [{ id: 77 }], rowCount: 1 });
    const repository = new PostgresAiUsageRepository(ctx.database);

    await expect(
      repository.reserve(
        USER,
        'tutor.chat',
        (counters) => counters.questionsToday < 3,
      ),
    ).resolves.toEqual({
      id: 77,
      counters: {
        tokensThisMonth: 10,
        questionsToday: 2,
        assistToday: 0,
      },
    });
    expect(ctx.query.mock.calls[0]?.[0]).toContain('pg_advisory_xact_lock');
    expect(ctx.query.mock.calls[3]?.[0]).toContain('RESERVATION_PENDING');
  });

  it('não cria reserva quando a cota já acabou', async () => {
    const ctx = context();
    ctx.query
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({
        rows: [{ tokens: '100000', questions: '3', assists: '0' }],
        rowCount: 1,
      });
    const repository = new PostgresAiUsageRepository(ctx.database);

    await expect(
      repository.reserve(USER, 'tutor.chat', () => false),
    ).resolves.toEqual({
      id: null,
      counters: {
        tokensThisMonth: 100000,
        questionsToday: 3,
        assistToday: 0,
      },
    });
    expect(ctx.query).toHaveBeenCalledTimes(3);
  });
});
