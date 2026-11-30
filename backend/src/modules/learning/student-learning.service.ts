import { Injectable } from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type {
  CompleteSessionInput,
  StudentLearningRepository,
} from '../../core/ports/student-learning-repository.js';
import { buildLearningPath } from '../../core/study/learning-path.js';
import { summarizeProgress } from '../../core/study/progress-summary.js';
import { applySessionOutcome } from '../../core/study/topic-progress.js';
import type { RealtimePublisher } from '../../core/ports/realtime-publisher.js';
import { decideNextActivity } from '../../core/study/study-decision.js';
import type { PredictionModelRepository } from '../../core/ports/prediction-model-repository.js';
import {
  BASELINE_MODEL_VERSION,
  predictCorrectness,
} from '../../core/study/correctness-model.js';
import { excludedTopicIds } from '../../core/study/topic-choice.js';
import { studyPace } from '../../core/study/study-pace.js';
import type { StudyPlanRepository } from '../../core/ports/study-plan-repository.js';

export class StudentLearningError extends Error {
  constructor(
    public readonly code: 'UNAVAILABLE' | 'CONFLICT' | 'NOT_FOUND',
    message: string,
  ) {
    super(message);
  }
}

@Injectable()
export class StudentLearningService {
  constructor(
    private readonly repository: StudentLearningRepository | null,
    private readonly realtime: RealtimePublisher | null = null,
    private readonly predictions: PredictionModelRepository | null = null,
    private readonly plans: Pick<StudyPlanRepository, 'find'> | null = null,
  ) {}

  async studyPlan(account: AuthAccount, studentObjectiveId?: string) {
    return this.required().listStudyTopics(
      account.id,
      account.role,
      studentObjectiveId,
    );
  }

  /** Programa do objetivo com o que o aluno escolheu estudar (BR-STUDY-012). */
  async topicChoices(account: AuthAccount, studentObjectiveId?: string) {
    return this.required().listTopicChoices(
      account.id,
      account.role,
      studentObjectiveId,
    );
  }

  async chooseTopics(
    account: AuthAccount,
    selectedTopicIds: unknown,
    studentObjectiveId?: string,
  ) {
    const repository = this.required();
    const current = await this.topicChoices(account, studentObjectiveId);
    if (!current.studentObjectiveId) {
      throw new StudentLearningError(
        'NOT_FOUND',
        'Configure um objetivo antes de escolher os assuntos.',
      );
    }
    const excluded = excludedTopicIds(
      current.topics.map(({ id }) => id),
      selectedTopicIds,
    );
    await repository.saveExcludedTopics(
      account.id,
      account.role,
      current.studentObjectiveId,
      excluded,
    );
    return this.topicChoices(account, current.studentObjectiveId);
  }

  async progress(account: AuthAccount, studentObjectiveId?: string) {
    const repository = this.required();
    const plan = await repository.listStudyTopics(
      account.id,
      account.role,
      studentObjectiveId,
    );
    const progress = await repository.listProgress(
      account.id,
      account.role,
      plan.topics.map(({ id }) => id),
    );
    const byId = new Map(progress.map((item) => [item.topicId, item]));
    return {
      studentObjectiveId: plan.studentObjectiveId,
      items: plan.topics.map((topic) => ({
        ...topic,
        progress: byId.get(topic.id) ?? null,
      })),
    };
  }

  async path(account: AuthAccount, now: string, studentObjectiveId?: string) {
    const state = await this.progress(account, studentObjectiveId);
    const progress = state.items.flatMap(({ progress }) =>
      progress ? [progress] : [],
    );
    const path = buildLearningPath({
      topics: state.items,
      progress,
      inProgressTopicIds: [],
      now,
    });
    // Ritmo até o prazo do plano (BR-STUDY-019): a 1ª sessão do objetivo marca o início.
    const [history, stored] = await Promise.all([
      this.required().listSessionRecords(
        account.id,
        account.role,
        state.studentObjectiveId ?? undefined,
      ),
      this.plans?.find(account) ?? null,
    ]);
    const pace = studyPace({
      studied: path.studied,
      total: path.total,
      firstStudiedAt: history[0]?.completedAt ?? null,
      now,
      timeToAchieve: stored?.plan.answers.timeToAchieve ?? null,
    });
    // Chance de acerto da próxima sessão em cada assunto (BR-STUDY-013).
    const model = (await this.predictions?.active()) ?? null;
    const byId = new Map(progress.map((item) => [item.topicId, item]));
    return {
      ...path,
      units: path.units.map((unit) => ({
        ...unit,
        nodes: unit.nodes.map((node) => ({
          ...node,
          predictedAccuracy: predictCorrectness(
            model,
            byId.get(node.topicId) ?? null,
            now,
          ).probability,
        })),
      })),
      predictionModel: model?.version ?? BASELINE_MODEL_VERSION,
      pace,
    };
  }

  async summary(
    account: AuthAccount,
    input: {
      now: string;
      timezoneOffsetMinutes: number;
      days?: number;
      studentObjectiveId?: string;
    },
  ) {
    const repository = this.required();
    const state = await this.progress(account, input.studentObjectiveId);
    const topicById = new Map(state.items.map((item) => [item.id, item]));
    const history = await repository.listSessionRecords(
      account.id,
      account.role,
      state.studentObjectiveId ?? undefined,
    );
    return summarizeProgress({
      history,
      progress: state.items.flatMap(({ progress }) => {
        if (!progress) return [];
        const topic = topicById.get(progress.topicId)!;
        return [
          {
            ...progress,
            disciplineId: topic.disciplineId,
            discipline: topic.discipline,
          },
        ];
      }),
      now: input.now,
      timezoneOffsetMinutes: input.timezoneOffsetMinutes,
      ...(input.days !== undefined ? { days: input.days } : {}),
    });
  }

  async nextActivity(
    account: AuthAccount,
    now: string,
    studentObjectiveId?: string,
  ) {
    const state = await this.progress(account, studentObjectiveId);
    const timestamp = Date.parse(now);
    const topic =
      state.items.find(
        ({ progress }) =>
          progress?.nextReviewAt !== null &&
          progress?.nextReviewAt !== undefined &&
          Date.parse(progress.nextReviewAt) <= timestamp,
      ) ??
      state.items.find(({ progress }) => !progress) ??
      state.items.find(({ progress }) => progress?.status !== 'MASTERED');
    if (!topic) return { topicId: null, decision: null };

    const reviewDue = Boolean(
      topic.progress?.nextReviewAt &&
      Date.parse(topic.progress.nextReviewAt) <= timestamp,
    );
    return {
      topicId: topic.id,
      decision: decideNextActivity({
        mastery: topic.progress?.mastery ?? 0,
        // Retention/misconception/prerequisite evidence is not persisted yet.
        // Use neutral deterministic fallbacks; a due review remains authoritative.
        retention: reviewDue ? 0.5 : 1,
        prerequisiteMastery: 1,
        misconceptionCount: 0,
        reviewDue,
      }),
    };
  }

  async completeSession(account: AuthAccount, input: CompleteSessionInput) {
    const repository = this.required();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const previous = await repository.findProgress(
        account.id,
        account.role,
        input.topicId,
      );
      const progress = applySessionOutcome(previous, {
        topicId: input.topicId,
        completedAt: input.completedAt,
        correct: input.correct,
        total: input.total,
        guessed: input.guessed,
        confidence: input.confidence,
      });
      const saved = await repository.saveSessionOutcome(
        account.id,
        account.role,
        previous?.version ?? 0,
        progress,
        input,
      );
      if (saved.kind !== 'CONFLICT') {
        if (saved.kind === 'SAVED') {
          this.realtime?.publishToUser(account.id, {
            type: 'progress.updated',
            occurredAt: new Date().toISOString(),
            data: { topicId: input.topicId, progress: saved.progress },
          });
        }
        return saved.progress;
      }
    }
    throw new StudentLearningError(
      'CONFLICT',
      'progress changed concurrently; retry the session outcome',
    );
  }

  private required(): StudentLearningRepository {
    if (!this.repository) {
      throw new StudentLearningError(
        'UNAVAILABLE',
        'persistent learning requires DATABASE_URL',
      );
    }
    return this.repository;
  }
}
