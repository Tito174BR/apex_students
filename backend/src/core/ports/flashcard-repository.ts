import type { FlashcardInput, ReviewState } from '../study/flashcards.js';
import type { AccountRole } from './auth-repository.js';

export interface Flashcard extends FlashcardInput {
  id: string;
  box: number;
  reviews: number;
  lapses: number;
  dueAt: string;
  lastReviewedAt: string | null;
  createdAt: string;
}

export interface FlashcardCounts {
  total: number;
  due: number;
  createdToday: number;
}

export interface FlashcardRepository {
  list(
    userId: string,
    role: AccountRole,
    filter: { dueOnly: boolean; limit: number },
  ): Promise<Flashcard[]>;
  counts(userId: string, role: AccountRole): Promise<FlashcardCounts>;
  /**
   * Cria o cartão se a decisão do Core ainda permitir, tudo na mesma transação
   * (dois pedidos juntos não furam o limite diário). `null` = não permitido.
   */
  create(
    userId: string,
    role: AccountRole,
    input: FlashcardInput,
    decide: (counts: FlashcardCounts) => { ok: boolean },
    initial: ReviewState,
  ): Promise<{ card: Flashcard } | { blocked: FlashcardCounts }>;
  update(
    userId: string,
    role: AccountRole,
    id: string,
    input: FlashcardInput,
  ): Promise<Flashcard | null>;
  remove(userId: string, role: AccountRole, id: string): Promise<boolean>;
  /** Aplica o novo estado calculado pelo Core. `null` = cartão não é desta conta. */
  review(
    userId: string,
    role: AccountRole,
    id: string,
    next: (current: ReviewState) => ReviewState,
    now: Date,
  ): Promise<Flashcard | null>;
}

export const FLASHCARD_REPOSITORY = Symbol('FLASHCARD_REPOSITORY');
