// Flashcards do estudante (BR-STUDY-008 a 010): cartões próprios com revisão
// espaçada em caixas (Leitner). Regras puras; a persistência fica no adaptador.

import { REVIEW_INTERVAL_DAYS } from './topic-progress.js';

export const FLASHCARD_FRONT_MAX = 300;
export const FLASHCARD_BACK_MAX = 1_000;
/** Teto de cartões guardados por conta (evita abuso de armazenamento). */
export const FLASHCARD_TOTAL_MAX = 1_000;
/** Caixa 0 = novo ou errado; caixas 1 a 4 seguem os intervalos de revisão do produto. */
export const FLASHCARD_MAX_BOX = 4;

export type FlashcardRating = 'AGAIN' | 'HARD' | 'GOOD' | 'EASY';
export const FLASHCARD_RATINGS: readonly FlashcardRating[] = [
  'AGAIN',
  'HARD',
  'GOOD',
  'EASY',
];

export interface FlashcardInput {
  front: string;
  back: string;
  topicId: string | null;
  discipline: string | null;
}

export interface ReviewState {
  box: number;
  reviews: number;
  lapses: number;
  dueAt: Date;
}

export function validateFlashcard(input: {
  front?: unknown;
  back?: unknown;
  topicId?: unknown;
  discipline?: unknown;
}): FlashcardInput {
  const clean = (value: unknown) =>
    typeof value === 'string' ? value.trim().replace(/[ \t]+/g, ' ') : '';
  const front = clean(input.front);
  const back = clean(input.back);
  if (!front) throw new Error('A frente do cartão é obrigatória.');
  if (!back) throw new Error('O verso do cartão é obrigatório.');
  if (front.length > FLASHCARD_FRONT_MAX) {
    throw new Error(`A frente pode ter até ${FLASHCARD_FRONT_MAX} caracteres.`);
  }
  if (back.length > FLASHCARD_BACK_MAX) {
    throw new Error(`O verso pode ter até ${FLASHCARD_BACK_MAX} caracteres.`);
  }
  const optional = (value: unknown, max: number) => {
    const text = clean(value);
    return text ? text.slice(0, max) : null;
  };
  return {
    front,
    back,
    topicId: optional(input.topicId, 200),
    discipline: optional(input.discipline, 200),
  };
}

export function validateRating(value: unknown): FlashcardRating {
  if (!FLASHCARD_RATINGS.includes(value as FlashcardRating)) {
    throw new Error('Avaliação inválida.');
  }
  return value as FlashcardRating;
}

export type CreationDecision =
  { ok: true } | { ok: false; reason: 'DAILY_LIMIT' | 'TOTAL_LIMIT' };

/** Criar cartão novo respeita o limite diário do plano; revisar não tem limite. */
export function canCreateFlashcard(input: {
  createdToday: number;
  perDay: number;
  total: number;
}): CreationDecision {
  if (input.total >= FLASHCARD_TOTAL_MAX) {
    return { ok: false, reason: 'TOTAL_LIMIT' };
  }
  if (input.createdToday >= input.perDay) {
    return { ok: false, reason: 'DAILY_LIMIT' };
  }
  return { ok: true };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Estado de um cartão recém-criado: vence na hora, para ser estudado de imediato. */
export function newCardState(now: Date): ReviewState {
  return { box: 0, reviews: 0, lapses: 0, dueAt: now };
}

/**
 * Próximo estado depois de uma revisão. "Errei" volta para a caixa 0 e o cartão
 * reaparece na hora; "difícil" repete o intervalo da caixa; "bom" sobe uma caixa
 * e "fácil" sobe duas.
 */
export function scheduleReview(
  state: ReviewState,
  rating: FlashcardRating,
  now: Date,
): ReviewState {
  const reviews = state.reviews + 1;
  if (rating === 'AGAIN') {
    return {
      box: 0,
      reviews,
      lapses: state.box > 0 ? state.lapses + 1 : state.lapses,
      dueAt: now,
    };
  }
  const box =
    rating === 'HARD'
      ? Math.max(1, state.box)
      : Math.min(FLASHCARD_MAX_BOX, state.box + (rating === 'EASY' ? 2 : 1));
  const days = REVIEW_INTERVAL_DAYS[box] ?? 1;
  return {
    box,
    reviews,
    lapses: state.lapses,
    dueAt: new Date(now.getTime() + days * DAY_MS),
  };
}

export function isDue(dueAt: Date, now: Date): boolean {
  return dueAt.getTime() <= now.getTime();
}
