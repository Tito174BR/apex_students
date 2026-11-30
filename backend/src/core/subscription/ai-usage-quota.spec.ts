import { PLAN_CATALOG } from './plan-catalog.js';
import { describe, expect, it } from 'vitest';
import {
  adminOverageCrossed,
  evaluateAiQuota,
  withAttachmentLimit,
} from './ai-usage-quota.js';

describe('evaluateAiQuota', () => {
  it('permite uso abaixo dos limites e informa o percentual de tokens', () => {
    const status = evaluateAiQuota('free', {
      tokensThisMonth: 25_000,
      questionsToday: 3,
      assistToday: 0,
    });
    expect(status.allowed).toBe(true);
    expect(status.blockedReason).toBeNull();
    expect(status.tokens).toEqual({
      used: 25_000,
      limit: 100_000,
      remaining: 75_000,
      percent: 25,
    });
    expect(status.questions).toEqual({ usedToday: 3, limitPerDay: 10 });
    expect(status.warning).toBe(false);
  });

  it('avisa a partir de 80% sem bloquear', () => {
    const status = evaluateAiQuota('free', {
      tokensThisMonth: 80_000,
      questionsToday: 0,
      assistToday: 0,
    });
    expect(status.warning).toBe(true);
    expect(status.allowed).toBe(true);
    expect(status.tokens.percent).toBe(80);
  });

  it('bloqueia ao esgotar os tokens do mês', () => {
    const status = evaluateAiQuota('free', {
      tokensThisMonth: 100_000,
      questionsToday: 0,
      assistToday: 0,
    });
    expect(status.allowed).toBe(false);
    expect(status.blockedReason).toBe('MONTHLY_TOKENS');
    expect(status.tokens.percent).toBe(100);
    expect(status.tokens.remaining).toBe(0);
  });

  it('limita a 100% mesmo quando a última resposta ultrapassa o orçamento', () => {
    const status = evaluateAiQuota('free', {
      tokensThisMonth: 100_900,
      questionsToday: 0,
      assistToday: 0,
    });
    expect(status.tokens.percent).toBe(100);
    expect(status.tokens.remaining).toBe(0);
  });

  it('limita o Gratuito a 10 perguntas por dia', () => {
    expect(
      evaluateAiQuota('free', {
        tokensThisMonth: 0,
        questionsToday: 9,
        assistToday: 0,
      }).allowed,
    ).toBe(true);
    const blocked = evaluateAiQuota('free', {
      tokensThisMonth: 0,
      questionsToday: 10,
      assistToday: 0,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.blockedReason).toBe('DAILY_QUESTIONS');
  });

  it('Pro e Apex não têm limite diário de perguntas', () => {
    for (const plan of ['pro', 'apex'] as const) {
      const status = evaluateAiQuota(plan, {
        tokensThisMonth: 0,
        questionsToday: 500,
        assistToday: 0,
      });
      expect(status.allowed).toBe(true);
      expect(status.questions.limitPerDay).toBeNull();
    }
  });

  it('Pro tem o triplo de tokens do Gratuito e Apex o dobro do Pro', () => {
    const limit = (plan: 'free' | 'pro' | 'apex') =>
      evaluateAiQuota(plan, {
        tokensThisMonth: 0,
        questionsToday: 0,
        assistToday: 0,
      }).tokens.limit;
    expect(limit('pro')).toBe(limit('free') * 3);
    expect(limit('apex')).toBe(limit('pro') * 2);
  });

  it('trata contadores inválidos como zero', () => {
    const status = evaluateAiQuota('pro', {
      tokensThisMonth: -5,
      questionsToday: -1,
      assistToday: 0,
    });
    expect(status.tokens.used).toBe(0);
    expect(status.questions.usedToday).toBe(0);
  });

  it('limita o apoio da página Aprender a 5 por dia no Gratuito, sem tocar nas perguntas do tutor', () => {
    const usage = { tokensThisMonth: 0, questionsToday: 0, assistToday: 5 };
    const assist = evaluateAiQuota('free', usage, 'learning.assist');
    expect(assist.allowed).toBe(false);
    expect(assist.blockedReason).toBe('DAILY_ASSIST');
    expect(assist.assist).toEqual({ usedToday: 5, limitPerDay: 5 });
    expect(evaluateAiQuota('free', usage, 'tutor.chat').allowed).toBe(true);
  });

  it('o limite diário de perguntas não bloqueia o apoio nem o diagnóstico', () => {
    const usage = { tokensThisMonth: 0, questionsToday: 10, assistToday: 0 };
    expect(evaluateAiQuota('free', usage, 'learning.assist').allowed).toBe(
      true,
    );
    expect(evaluateAiQuota('free', usage, 'learning.diagnostic').allowed).toBe(
      true,
    );
  });

  it('Pro e Apex usam o apoio da página Aprender sem limite diário', () => {
    for (const plan of ['pro', 'apex'] as const) {
      const status = evaluateAiQuota(
        plan,
        { tokensThisMonth: 0, questionsToday: 0, assistToday: 999 },
        'learning.assist',
      );
      expect(status.allowed).toBe(true);
      expect(status.assist.limitPerDay).toBeNull();
    }
  });

  it('esgotar tokens bloqueia qualquer operação', () => {
    const usage = {
      tokensThisMonth: 100_000,
      questionsToday: 0,
      assistToday: 0,
    };
    for (const op of [
      'tutor.chat',
      'learning.assist',
      'learning.diagnostic',
    ] as const) {
      expect(evaluateAiQuota('free', usage, op).blockedReason).toBe(
        'MONTHLY_TOKENS',
      );
    }
  });
});

describe('ADMIN sem limite de IA (decidido em 2026-11-12)', () => {
  const apexLimit = PLAN_CATALOG.apex.limits.aiTokensPerMonth;

  it('nunca bloqueia e mede contra a cota do Apex, passando de 100%', () => {
    const status = evaluateAiQuota(
      'free',
      {
        tokensThisMonth: (apexLimit * 23) / 10,
        questionsToday: 999,
        assistToday: 999,
      },
      'tutor.chat',
      'ADMIN',
    );
    expect(status).toMatchObject({
      allowed: true,
      blockedReason: null,
      unlimited: true,
      plan: 'apex',
      tokens: { limit: apexLimit, percent: 230 },
      questions: { limitPerDay: null },
    });
  });

  it('aluno continua com o limite do plano', () => {
    const status = evaluateAiQuota(
      'free',
      { tokensThisMonth: 10_000_000, questionsToday: 0, assistToday: 0 },
      'tutor.chat',
      'STUDENT',
    );
    expect(status.allowed).toBe(false);
    expect(status.unlimited).toBe(false);
  });

  it('alerta ao atravessar 100%, 150%, 200%...', () => {
    expect(adminOverageCrossed(90, 99)).toBeNull();
    expect(adminOverageCrossed(99, 101)).toBe(100);
    expect(adminOverageCrossed(120, 149)).toBeNull();
    expect(adminOverageCrossed(149, 160)).toBe(150);
    expect(adminOverageCrossed(160, 260)).toBe(250);
  });
});

describe('withAttachmentLimit (BR-AI-015)', () => {
  const counters = (tokensThisMonth: number) => ({
    tokensThisMonth,
    questionsToday: 0,
    assistToday: 0,
  });

  it('bloqueia quando o anexo passa dos tokens que restam no mês', () => {
    const status = withAttachmentLimit(
      evaluateAiQuota('free', counters(99_000)),
      1_001,
    );
    expect(status.allowed).toBe(false);
    expect(status.blockedReason).toBe('ATTACHMENT_TOKENS');
  });

  it('deixa passar o anexo que cabe no saldo', () => {
    const status = withAttachmentLimit(
      evaluateAiQuota('free', counters(99_000)),
      1_000,
    );
    expect(status.allowed).toBe(true);
  });

  it('não muda o motivo de quem já está bloqueado nem limita ADMIN', () => {
    expect(
      withAttachmentLimit(evaluateAiQuota('free', counters(100_000)), 10)
        .blockedReason,
    ).toBe('MONTHLY_TOKENS');
    expect(
      withAttachmentLimit(
        evaluateAiQuota('free', counters(10_000_000), 'tutor.chat', 'ADMIN'),
        1_000_000,
      ).allowed,
    ).toBe(true);
  });
});
