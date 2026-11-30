import type { StudyPlan } from '../study/study-plan.js';

export const STUDY_PLAN_REPOSITORY = Symbol('STUDY_PLAN_REPOSITORY');

export interface StoredStudyPlan {
  plan: StudyPlan;
  updatedAt: string;
}

/** Plano de estudo por conta (RLS: cada um só acessa o seu). */
export interface StudyPlanRepository {
  find(account: { id: string; role: string }): Promise<StoredStudyPlan | null>;
  save(
    account: { id: string; role: string },
    plan: StudyPlan,
  ): Promise<StoredStudyPlan>;
}
