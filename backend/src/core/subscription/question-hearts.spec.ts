import { describe, expect, it } from 'vitest';
import {
  HEART_RULES,
  heartsStatus,
  refundHeart,
  settleHearts,
  spendHeart,
  weekStart,
} from './question-hearts.js';

// Sábado 24/10/2026 12:00 UTC. A semana de São Paulo começou na segunda 19/10 00:00 (03:00 UTC).
const T0 = new Date('2026-10-24T12:00:00Z');
const NEXT_MONDAY = new Date('2026-10-26T03:00:00Z');

describe('corações das questões geradas por IA', () => {
  it('cada plano tem seu máximo', () => {
    expect(HEART_RULES.free).toEqual({ max: 35 });
    expect(HEART_RULES.pro).toEqual({ max: 70 });
    expect(HEART_RULES.apex).toEqual({ max: 120 });
  });

  it('a semana começa na segunda 00:00 de São Paulo', () => {
    expect(weekStart(T0).toISOString()).toBe('2026-10-19T03:00:00.000Z');
    // Domingo 23:59 em São Paulo ainda é a semana anterior; segunda 00:00 já é a nova.
    expect(weekStart(new Date('2026-10-26T02:59:00Z')).toISOString()).toBe(
      '2026-10-19T03:00:00.000Z',
    );
    expect(weekStart(NEXT_MONDAY).toISOString()).toBe(
      NEXT_MONDAY.toISOString(),
    );
  });

  it('quem nunca gerou começa com todos os corações e vê a renovação', () => {
    const status = heartsStatus('free', null, T0);
    expect(status.hearts).toBe(35);
    expect(status.renewsAt).toBe(NEXT_MONDAY.toISOString());
  });

  it('gastar um coração reduz o saldo', () => {
    const spent = spendHeart('free', null, T0);
    expect(spent.ok).toBe(true);
    expect(spent.next.hearts).toBe(34);
    expect(heartsStatus('free', spent.next, T0).hearts).toBe(34);
  });

  it('sem coração não gera e nada muda', () => {
    const blocked = spendHeart('free', { hearts: 0, updatedAt: T0 }, T0);
    expect(blocked.ok).toBe(false);
    expect(blocked.next.hearts).toBe(0);
  });

  it('não há recuperação durante a semana', () => {
    const stored = { hearts: 0, updatedAt: T0 };
    const later = new Date('2026-10-26T02:59:00Z');
    expect(settleHearts('free', stored, later).hearts).toBe(0);
  });

  it('na segunda-feira o saldo volta ao máximo do plano', () => {
    const stored = { hearts: 0, updatedAt: T0 };
    expect(settleHearts('free', stored, NEXT_MONDAY).hearts).toBe(35);
    expect(settleHearts('apex', stored, NEXT_MONDAY).hearts).toBe(120);
  });

  it('ao mudar de plano, o saldo respeita o máximo do novo plano', () => {
    expect(
      settleHearts('free', { hearts: 100, updatedAt: T0 }, T0).hearts,
    ).toBe(35);
  });

  it('o reembolso devolve um coração sem passar do máximo', () => {
    const spent = spendHeart('pro', null, T0).next;
    expect(refundHeart('pro', spent, T0).hearts).toBe(70);
    expect(refundHeart('pro', { hearts: 70, updatedAt: T0 }, T0).hearts).toBe(
      70,
    );
  });
});
