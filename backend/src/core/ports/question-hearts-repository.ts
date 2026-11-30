import type { HeartsStatus } from '../subscription/question-hearts.js';
import type { SubscriptionPlan } from '../subscription/plan-catalog.js';
import type { AccountRole } from './auth-repository.js';

export interface QuestionHeartsRepository {
  status(
    userId: string,
    role: AccountRole,
    plan: SubscriptionPlan,
    now: Date,
  ): Promise<HeartsStatus>;
  /** Gasta um coração de forma atômica; `ok: false` quando não há nenhum. */
  spend(
    userId: string,
    role: AccountRole,
    plan: SubscriptionPlan,
    now: Date,
  ): Promise<{ ok: boolean; status: HeartsStatus }>;
  refund(
    userId: string,
    role: AccountRole,
    plan: SubscriptionPlan,
    now: Date,
  ): Promise<HeartsStatus>;
}

export const QUESTION_HEARTS_REPOSITORY = Symbol('QUESTION_HEARTS_REPOSITORY');
