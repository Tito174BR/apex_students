import { describe, expect, it } from 'vitest';
import {
  ADMIN_PAGE_SIZE_MAX,
  canReactivate,
  canSuspend,
  cleanSearch,
  readPage,
  validateFeedbackStatus,
  validateReason,
  validateReportOutcome,
} from './admin-policy.js';

describe('canSuspend / canReactivate', () => {
  const target = { id: 't', role: 'STUDENT', status: 'ACTIVE' };

  it('suspende estudante ativo', () => {
    expect(canSuspend({ actorId: 'a', target })).toEqual({ ok: true });
  });

  it('não suspende a si mesmo, outro admin ou o serviço', () => {
    expect(canSuspend({ actorId: 't', target })).toEqual({
      ok: false,
      reason: 'SELF',
    });
    expect(
      canSuspend({ actorId: 'a', target: { ...target, role: 'ADMIN' } }),
    ).toEqual({
      ok: false,
      reason: 'PROTECTED_ROLE',
    });
    expect(
      canSuspend({ actorId: 'a', target: { ...target, role: 'SERVICE' } }),
    ).toEqual({
      ok: false,
      reason: 'PROTECTED_ROLE',
    });
  });

  it('não suspende quem já não está ativo', () => {
    for (const status of ['SUSPENDED', 'PENDING', 'DELETED']) {
      expect(
        canSuspend({ actorId: 'a', target: { ...target, status } }),
      ).toEqual({
        ok: false,
        reason: 'NOT_ACTIVE',
      });
    }
  });

  it('só reativa quem está suspenso', () => {
    expect(canReactivate({ status: 'SUSPENDED' })).toEqual({ ok: true });
    expect(canReactivate({ status: 'ACTIVE' })).toEqual({
      ok: false,
      reason: 'NOT_SUSPENDED',
    });
  });
});

describe('validateReason', () => {
  it('aceita motivo de tamanho razoável e limpa espaços', () => {
    expect(validateReason('  spam   repetido  ')).toBe('spam repetido');
  });

  it('exige e limita o motivo', () => {
    expect(() => validateReason('')).toThrow('motivo');
    expect(() => validateReason('abc')).toThrow('5');
    expect(() => validateReason('x'.repeat(201))).toThrow('200');
    expect(() => validateReason(undefined)).toThrow();
  });
});

describe('validações de estado', () => {
  it('feedback: NEW, READ ou RESOLVED', () => {
    expect(validateFeedbackStatus('READ')).toBe('READ');
    expect(() => validateFeedbackStatus('DONE')).toThrow();
  });

  it('denúncia: arquivar ou suspender o autor', () => {
    expect(validateReportOutcome('DISMISSED')).toBe('DISMISSED');
    expect(validateReportOutcome('AUTHOR_SUSPENDED')).toBe('AUTHOR_SUSPENDED');
    expect(() => validateReportOutcome('BAN_FOREVER')).toThrow();
  });
});

describe('readPage', () => {
  it('usa 1ª página e 20 itens por padrão', () => {
    expect(readPage({})).toEqual({ page: 1, pageSize: 20, offset: 0 });
  });

  it('calcula o deslocamento e limita o tamanho', () => {
    expect(readPage({ page: '3', pageSize: '10' })).toEqual({
      page: 3,
      pageSize: 10,
      offset: 20,
    });
    expect(readPage({ pageSize: 100_000 }).pageSize).toBe(ADMIN_PAGE_SIZE_MAX);
  });

  it('número inválido cai no padrão', () => {
    expect(readPage({ page: '-4', pageSize: 'abc' })).toEqual({
      page: 1,
      pageSize: 20,
      offset: 0,
    });
    expect(readPage({ page: 1.5 }).page).toBe(1);
  });
});

describe('cleanSearch', () => {
  it('tira curingas do LIKE e limita o tamanho', () => {
    expect(cleanSearch('  ana%_\\ ')).toBe('ana');
    expect(cleanSearch('x'.repeat(200))).toHaveLength(80);
    expect(cleanSearch(undefined)).toBe('');
  });
});
