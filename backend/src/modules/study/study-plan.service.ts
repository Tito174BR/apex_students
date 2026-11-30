import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  StoredStudyPlan,
  StudyPlanRepository,
} from '../../core/ports/study-plan-repository.js';
import {
  isStudyPlanError,
  normalizeStudyPlan,
} from '../../core/study/study-plan.js';
import type { SubscriptionPlan } from '../../core/subscription/plan-catalog.js';

type Account = { id: string; role: string; plan?: SubscriptionPlan };

@Injectable()
export class StudyPlanService {
  constructor(private readonly repository: StudyPlanRepository | null) {}

  private get repo(): StudyPlanRepository {
    if (!this.repository) {
      throw new ServiceUnavailableException('DATABASE_URL is required');
    }
    return this.repository;
  }

  /** Plano salvo da conta (null = ainda não fez o onboarding nesta conta). */
  async find(account: Account): Promise<{ plan: StoredStudyPlan | null }> {
    return { plan: await this.repo.find(account) };
  }

  save(account: Account, body: unknown): Promise<StoredStudyPlan> {
    let plan;
    try {
      // O limite de objetivos vem do plano da conta autenticada, nunca do corpo.
      plan = normalizeStudyPlan(body, account.plan ?? 'free');
    } catch (error) {
      if (isStudyPlanError(error)) {
        throw new BadRequestException((error as Error).message);
      }
      throw error;
    }
    return this.repo.save(account, plan);
  }
}
