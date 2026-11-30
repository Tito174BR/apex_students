import {
  BadRequestException,
  HttpException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type {
  Flashcard,
  FlashcardCounts,
  FlashcardRepository,
} from '../../core/ports/flashcard-repository.js';
import {
  FLASHCARD_TOTAL_MAX,
  canCreateFlashcard,
  newCardState,
  scheduleReview,
  validateFlashcard,
  validateRating,
} from '../../core/study/flashcards.js';
import { PLAN_CATALOG } from '../../core/subscription/plan-catalog.js';

export interface FlashcardSummary {
  total: number;
  due: number;
  createdToday: number;
  /** Quantos cartões novos o plano permite por dia. */
  limitPerDay: number;
  /** Quantos ainda cabem hoje. */
  remainingToday: number;
}

const LIST_LIMIT = 200;

export class FlashcardsService {
  constructor(private readonly repository: FlashcardRepository | null) {}

  async list(account: AuthAccount, dueOnly: boolean) {
    const repository = this.required();
    const [items, counts] = await Promise.all([
      repository.list(account.id, account.role, {
        dueOnly,
        limit: LIST_LIMIT,
      }),
      repository.counts(account.id, account.role),
    ]);
    return { items, summary: summarize(account, counts) };
  }

  async create(account: AuthAccount, body: Record<string, unknown>) {
    const input = this.validated(body);
    const perDay = PLAN_CATALOG[account.plan].limits.flashcardsPerDay;
    const result = await this.required().create(
      account.id,
      account.role,
      input,
      (counts) => canCreateFlashcard({ ...counts, perDay }),
      newCardState(new Date()),
    );
    if ('blocked' in result) {
      const decision = canCreateFlashcard({ ...result.blocked, perDay });
      const total = !decision.ok && decision.reason === 'TOTAL_LIMIT';
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          code: total ? 'FLASHCARD_TOTAL_LIMIT' : 'FLASHCARD_DAILY_LIMIT',
          message: total
            ? `Você chegou ao máximo de ${FLASHCARD_TOTAL_MAX} flashcards guardados. Exclua alguns para criar novos.`
            : `Você atingiu o limite de ${perDay} flashcards novos por dia do seu plano. Revisar cartões continua liberado.`,
          summary: summarize(account, result.blocked),
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const counts = await this.required().counts(account.id, account.role);
    return { card: result.card, summary: summarize(account, counts) };
  }

  async update(
    account: AuthAccount,
    id: string,
    body: Record<string, unknown>,
  ) {
    const card = await this.required().update(
      account.id,
      account.role,
      id,
      this.validated(body),
    );
    if (!card) throw new NotFoundException('Flashcard não encontrado.');
    return card;
  }

  async remove(account: AuthAccount, id: string): Promise<void> {
    if (!(await this.required().remove(account.id, account.role, id))) {
      throw new NotFoundException('Flashcard não encontrado.');
    }
  }

  async review(account: AuthAccount, id: string, rating: unknown) {
    let valid;
    try {
      valid = validateRating(rating);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    const now = new Date();
    const card: Flashcard | null = await this.required().review(
      account.id,
      account.role,
      id,
      (current) => scheduleReview(current, valid, now),
      now,
    );
    if (!card) throw new NotFoundException('Flashcard não encontrado.');
    return card;
  }

  private validated(body: Record<string, unknown>) {
    try {
      return validateFlashcard(body);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
  }

  private required(): FlashcardRepository {
    if (!this.repository) {
      throw new ServiceUnavailableException(
        'Flashcards exigem o banco de dados.',
      );
    }
    return this.repository;
  }
}

function summarize(
  account: AuthAccount,
  counts: FlashcardCounts,
): FlashcardSummary {
  const limitPerDay = PLAN_CATALOG[account.plan].limits.flashcardsPerDay;
  return {
    ...counts,
    limitPerDay,
    remainingToday: Math.max(0, limitPerDay - counts.createdToday),
  };
}
