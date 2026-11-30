import { describe, expect, it } from 'vitest';
import {
  FLASHCARD_BACK_MAX,
  FLASHCARD_FRONT_MAX,
  FLASHCARD_TOTAL_MAX,
  canCreateFlashcard,
  isDue,
  newCardState,
  scheduleReview,
  validateFlashcard,
  validateRating,
} from './flashcards.js';

const now = new Date('2026-10-24T12:00:00Z');
const inDays = (days: number) => new Date(now.getTime() + days * 86_400_000);

describe('validateFlashcard', () => {
  it('limpa espaços e guarda assunto e disciplina opcionais', () => {
    expect(
      validateFlashcard({
        front: '  O que é   proporção? ',
        back: 'Igualdade entre razões.',
        topicId: 'matematica:regra-de-tres',
        discipline: ' Matemática ',
      }),
    ).toEqual({
      front: 'O que é proporção?',
      back: 'Igualdade entre razões.',
      topicId: 'matematica:regra-de-tres',
      discipline: 'Matemática',
    });
    expect(validateFlashcard({ front: 'a', back: 'b' })).toMatchObject({
      topicId: null,
      discipline: null,
    });
  });

  it('rejeita frente ou verso vazios ou longos demais', () => {
    expect(() => validateFlashcard({ front: ' ', back: 'x' })).toThrow(
      'frente',
    );
    expect(() => validateFlashcard({ front: 'x', back: '' })).toThrow('verso');
    expect(() =>
      validateFlashcard({
        front: 'x'.repeat(FLASHCARD_FRONT_MAX + 1),
        back: 'y',
      }),
    ).toThrow('300');
    expect(() =>
      validateFlashcard({
        front: 'x',
        back: 'y'.repeat(FLASHCARD_BACK_MAX + 1),
      }),
    ).toThrow('1000');
    expect(() => validateFlashcard({ front: 5, back: {} })).toThrow();
  });
});

describe('validateRating', () => {
  it('aceita as quatro avaliações e rejeita o resto', () => {
    for (const rating of ['AGAIN', 'HARD', 'GOOD', 'EASY']) {
      expect(validateRating(rating)).toBe(rating);
    }
    expect(() => validateRating('OK')).toThrow();
    expect(() => validateRating(undefined)).toThrow();
  });
});

describe('canCreateFlashcard', () => {
  it('respeita o limite diário do plano', () => {
    expect(
      canCreateFlashcard({ createdToday: 4, perDay: 5, total: 10 }),
    ).toEqual({ ok: true });
    expect(
      canCreateFlashcard({ createdToday: 5, perDay: 5, total: 10 }),
    ).toEqual({
      ok: false,
      reason: 'DAILY_LIMIT',
    });
  });

  it('respeita o teto de cartões guardados, mesmo com saldo diário', () => {
    expect(
      canCreateFlashcard({
        createdToday: 0,
        perDay: 20,
        total: FLASHCARD_TOTAL_MAX,
      }),
    ).toEqual({ ok: false, reason: 'TOTAL_LIMIT' });
  });
});

describe('scheduleReview', () => {
  it('cartão novo vence na hora', () => {
    const card = newCardState(now);
    expect(card.box).toBe(0);
    expect(isDue(card.dueAt, now)).toBe(true);
  });

  it('"bom" sobe uma caixa e usa os intervalos de 1, 3, 7 e 21 dias', () => {
    let state = newCardState(now);
    const days: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      state = scheduleReview(state, 'GOOD', now);
      days.push((state.dueAt.getTime() - now.getTime()) / 86_400_000);
    }
    expect(days).toEqual([1, 3, 7, 21]);
    expect(state.box).toBe(4);
    // não passa da última caixa
    expect(scheduleReview(state, 'GOOD', now).box).toBe(4);
  });

  it('"fácil" sobe duas caixas', () => {
    const state = scheduleReview(newCardState(now), 'EASY', now);
    expect(state.box).toBe(2);
    expect(state.dueAt).toEqual(inDays(3));
  });

  it('"difícil" repete o intervalo da caixa, no mínimo de 1 dia', () => {
    const fresh = scheduleReview(newCardState(now), 'HARD', now);
    expect(fresh.box).toBe(1);
    expect(fresh.dueAt).toEqual(inDays(1));
    const mid = scheduleReview(
      { box: 3, reviews: 5, lapses: 0, dueAt: now },
      'HARD',
      now,
    );
    expect(mid.box).toBe(3);
    expect(mid.dueAt).toEqual(inDays(7));
  });

  it('"errei" volta para a caixa 0, reaparece na hora e conta a falha só de cartão já aprendido', () => {
    const learned = scheduleReview(
      { box: 3, reviews: 5, lapses: 1, dueAt: now },
      'AGAIN',
      now,
    );
    expect(learned).toEqual({ box: 0, reviews: 6, lapses: 2, dueAt: now });
    const fresh = scheduleReview(newCardState(now), 'AGAIN', now);
    expect(fresh.lapses).toBe(0);
    expect(isDue(fresh.dueAt, now)).toBe(true);
  });

  it('cada revisão soma ao contador', () => {
    const once = scheduleReview(newCardState(now), 'GOOD', now);
    expect(scheduleReview(once, 'GOOD', now).reviews).toBe(2);
  });
});
