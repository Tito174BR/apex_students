import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { StudentLearningRepository } from '../../core/ports/student-learning-repository.js';
import { StudentLearningService } from './student-learning.service.js';

const account = {
  id: '00000000-0000-4000-8000-000000000001',
  role: 'STUDENT',
} as AuthAccount;

describe('StudentLearningService', () => {
  it('salva como excluídos os assuntos do programa que o aluno não escolheu', async () => {
    const objectiveId = '00000000-0000-4000-8000-000000000002';
    const topic = (id: string) => ({
      id,
      topic: id,
      disciplineId: 'd',
      discipline: 'D',
      unitOrder: 0,
      topicOrder: 0,
      selected: true,
    });
    const saveExcludedTopics = vi.fn().mockResolvedValue(undefined);
    const repository = {
      listTopicChoices: vi.fn().mockResolvedValue({
        studentObjectiveId: objectiveId,
        topics: [topic('a'), topic('b')],
      }),
      saveExcludedTopics,
    } as unknown as StudentLearningRepository;
    const service = new StudentLearningService(repository);

    await service.chooseTopics(account, ['b']);
    expect(saveExcludedTopics).toHaveBeenCalledWith(
      account.id,
      'STUDENT',
      objectiveId,
      ['a'],
    );
    await expect(service.chooseTopics(account, [])).rejects.toThrow(
      'pelo menos um',
    );
    expect(saveExcludedTopics).toHaveBeenCalledTimes(1);
  });

  it('derives the dashboard recommendation from persisted due progress', async () => {
    const repository = {
      listStudyTopics: vi.fn().mockResolvedValue({
        studentObjectiveId: '00000000-0000-4000-8000-000000000002',
        topics: [
          {
            id: '00000000-0000-4000-8000-000000000004',
            topic: 'Regra de três',
            disciplineId: '00000000-0000-4000-8000-000000000005',
            discipline: 'Matemática',
            unitOrder: 0,
            topicOrder: 0,
          },
        ],
      }),
      listProgress: vi.fn().mockResolvedValue([
        {
          topicId: '00000000-0000-4000-8000-000000000004',
          status: 'REVIEWING',
          mastery: 0.7,
          sessions: 2,
          reviewStage: 2,
          lastStudiedAt: '2026-10-15T12:00:00.000Z',
          nextReviewAt: '2026-10-18T11:00:00.000Z',
          version: 2,
        },
      ]),
    } as unknown as StudentLearningRepository;
    const service = new StudentLearningService(repository);

    await expect(
      service.nextActivity(account, '2026-10-18T12:00:00.000Z'),
    ).resolves.toMatchObject({
      topicId: '00000000-0000-4000-8000-000000000004',
      decision: { activity: 'REVIEW' },
    });
  });

  it('calculates progress in the domain and persists it with optimistic versioning', async () => {
    const saveSessionOutcome = vi
      .fn()
      .mockImplementation(
        async (
          _userId: string,
          _role: string,
          _version: number,
          progress: object,
        ) => ({ kind: 'SAVED', progress: { ...progress, version: 1 } }),
      );
    const repository = {
      findProgress: vi.fn().mockResolvedValue(null),
      saveSessionOutcome,
    } as unknown as StudentLearningRepository;
    const publishToUser = vi.fn();
    const service = new StudentLearningService(repository, { publishToUser });

    const result = await service.completeSession(account, {
      idempotencyKey: '00000000-0000-4000-8000-000000000003',
      topicId: '00000000-0000-4000-8000-000000000004',
      completedAt: '2026-10-17T12:00:00.000Z',
      minutes: 25,
      correct: 4,
      total: 5,
      guessed: 1,
      confidence: 3,
    });

    expect(result.sessions).toBe(1);
    expect(saveSessionOutcome).toHaveBeenCalledWith(
      account.id,
      account.role,
      0,
      expect.objectContaining({ sessions: 1 }),
      expect.objectContaining({ minutes: 25 }),
    );
    expect(publishToUser).toHaveBeenCalledWith(
      account.id,
      expect.objectContaining({ type: 'progress.updated' }),
    );
  });

  it('returns an idempotent existing result without emitting a duplicate event', async () => {
    const existing = {
      topicId: '00000000-0000-4000-8000-000000000004',
      status: 'LEARNING' as const,
      mastery: 0.5,
      sessions: 1,
      reviewStage: 1,
      lastStudiedAt: '2026-10-17T12:00:00.000Z',
      nextReviewAt: '2026-10-18T12:00:00.000Z',
      version: 1,
    };
    const repository = {
      findProgress: vi.fn().mockResolvedValue(existing),
      saveSessionOutcome: vi.fn().mockResolvedValue({
        kind: 'EXISTING',
        progress: existing,
      }),
    } as unknown as StudentLearningRepository;
    const publishToUser = vi.fn();
    const service = new StudentLearningService(repository, { publishToUser });

    await service.completeSession(account, {
      idempotencyKey: '00000000-0000-4000-8000-000000000003',
      topicId: existing.topicId,
      completedAt: '2026-10-17T12:00:00.000Z',
      minutes: 25,
      correct: 4,
      total: 5,
      guessed: 1,
      confidence: 3,
    });
    expect(publishToUser).not.toHaveBeenCalled();
  });

  it('mostra na trilha a chance de acerto do modelo ativo ou da linha de base (BR-STUDY-013)', async () => {
    const topicId = '00000000-0000-4000-8000-000000000004';
    const repository = {
      listStudyTopics: vi.fn().mockResolvedValue({
        studentObjectiveId: '00000000-0000-4000-8000-000000000002',
        topics: [
          {
            id: topicId,
            topic: 'Regra de três',
            disciplineId: 'mat',
            discipline: 'Matemática',
            unitOrder: 0,
            topicOrder: 0,
          },
          {
            id: 'novo',
            topic: 'Porcentagem',
            disciplineId: 'mat',
            discipline: 'Matemática',
            unitOrder: 0,
            topicOrder: 1,
          },
        ],
      }),
      listProgress: vi.fn().mockResolvedValue([
        {
          topicId,
          status: 'REVIEWING',
          mastery: 0.7,
          sessions: 2,
          reviewStage: 2,
          lastStudiedAt: '2026-10-15T12:00:00.000Z',
          nextReviewAt: '2026-10-18T11:00:00.000Z',
          version: 2,
        },
      ]),
      listSessionRecords: vi.fn().mockResolvedValue([]),
    } as unknown as StudentLearningRepository;
    const now = '2026-10-16T12:00:00.000Z';
    const nodes = (path: {
      units: { nodes: { predictedAccuracy: number }[] }[];
    }) => path.units[0]!.nodes.map((n) => n.predictedAccuracy);

    const baseline = await new StudentLearningService(repository).path(
      account,
      now,
    );
    expect(baseline.predictionModel).toBe('baseline-mastery');
    expect(nodes(baseline)).toEqual([0.7, 0.5]);

    const active = vi.fn().mockResolvedValue({
      version: 'v1',
      features: [
        'mastery',
        'review_stage',
        'sessions',
        'days_since_last',
        'days_overdue',
      ],
      bias: 0,
      weights: [0, 0, 0, 0, 0],
    });
    const trained = await new StudentLearningService(repository, null, {
      active,
    } as never).path(account, now);
    expect(trained.predictionModel).toBe('v1');
    expect(nodes(trained)).toEqual([0.5, 0.5]);
  });

  it('a trilha traz o ritmo até o prazo do plano (BR-STUDY-019)', async () => {
    const topic = (id: string, order: number) => ({
      id,
      topic: id,
      disciplineId: 'mat',
      discipline: 'Matemática',
      unitOrder: 0,
      topicOrder: order,
    });
    const repository = {
      listStudyTopics: vi.fn().mockResolvedValue({
        studentObjectiveId: '00000000-0000-4000-8000-000000000002',
        topics: [topic('a', 0), topic('b', 1), topic('c', 2), topic('d', 3)],
      }),
      listProgress: vi.fn().mockResolvedValue([
        {
          topicId: 'a',
          status: 'LEARNING',
          mastery: 0.5,
          sessions: 1,
          reviewStage: 0,
          lastStudiedAt: '2026-10-02T12:00:00.000Z',
          nextReviewAt: null,
          version: 1,
        },
      ]),
      listSessionRecords: vi
        .fn()
        .mockResolvedValue([{ completedAt: '2026-10-02T12:00:00.000Z' }]),
    } as unknown as StudentLearningRepository;
    const plans = {
      find: vi.fn().mockResolvedValue({
        plan: { answers: { timeToAchieve: '1a3meses' } },
      }),
    };
    // 1 assunto em 2 semanas; faltam 3 → 6 semanas; 2 + 6 ≤ 13.
    const path = await new StudentLearningService(
      repository,
      null,
      null,
      plans as never,
    ).path(account, '2026-10-16T12:00:00.000Z');
    expect(path.pace).toEqual({ weeksLeft: 6, onTrack: true });
    expect(plans.find).toHaveBeenCalledWith(account);
  });
});
