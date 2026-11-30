import { describe, expect, it, vi } from 'vitest';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresStudentLearningRepository } from './postgres-student-learning.repository.js';

describe('PostgresStudentLearningRepository', () => {
  it('associates an outcome with the current objective and validates its topic', async () => {
    const objectiveId = '00000000-0000-4000-8000-000000000020';
    const topicId = '00000000-0000-4000-8000-000000000030';
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: objectiveId }] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [{}] })
      .mockResolvedValueOnce({
        rows: [
          {
            topic_id: topicId,
            status: 'LEARNING',
            mastery: 0.5,
            sessions: 1,
            review_stage: 1,
            last_studied_at: '2026-10-18T12:00:00.000Z',
            next_review_at: '2026-10-19T12:00:00.000Z',
            version: 1,
          },
        ],
      })
      .mockResolvedValueOnce({ rowCount: 1, rows: [] });
    const database = {
      runAsUser: vi.fn(
        async (
          _userId: string,
          _role: string,
          operation: (client: object) => Promise<unknown>,
        ) => operation({ query }),
      ),
    } as unknown as RlsDatabaseContext;
    const repository = new PostgresStudentLearningRepository(database);

    const saved = await repository.saveSessionOutcome(
      '00000000-0000-4000-8000-000000000010',
      'STUDENT',
      0,
      {
        topicId,
        status: 'LEARNING',
        mastery: 0.5,
        sessions: 1,
        reviewStage: 1,
        lastStudiedAt: '2026-10-18T12:00:00.000Z',
        nextReviewAt: '2026-10-19T12:00:00.000Z',
      },
      {
        idempotencyKey: '00000000-0000-4000-8000-000000000040',
        topicId,
        completedAt: '2026-10-18T12:00:00.000Z',
        minutes: 25,
        correct: 4,
        total: 5,
        guessed: 1,
        confidence: 3,
      },
    );

    expect(saved.kind).toBe('SAVED');
    expect(query.mock.calls[2]?.[0]).toContain(
      'JOIN learning.objective_topics',
    );
    expect(query.mock.calls[2]?.[1]).toEqual([
      objectiveId,
      '00000000-0000-4000-8000-000000000010',
      topicId,
    ]);
    expect(query.mock.calls[4]?.[1]?.[2]).toBe(objectiveId);
  });

  it('vincula a conta ao objetivo do programa escolhido no plano quando ainda não há objetivo', async () => {
    const userId = '00000000-0000-4000-8000-000000000010';
    const objectiveId = '00000000-0000-4000-8000-000000000050';
    const studentObjectiveId = '00000000-0000-4000-8000-000000000060';
    const topicId = '00000000-0000-4000-8000-000000000030';
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: objectiveId }] })
      .mockResolvedValueOnce({ rows: [{ id: studentObjectiveId }] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: topicId,
            topic: 'NR-6: Equipamento de Proteção Individual',
            discipline_id: '00000000-0000-4000-8000-000000000070',
            discipline: 'Legislação e Normas Regulamentadoras',
            unit_order: 0,
            topic_order: 2,
            selected: true,
            possible: true,
          },
          {
            id: '00000000-0000-4000-8000-000000000031',
            topic: 'NR-10: Eletricidade',
            discipline_id: '00000000-0000-4000-8000-000000000070',
            discipline: 'Legislação e Normas Regulamentadoras',
            unit_order: 0,
            topic_order: 3,
            selected: false,
            possible: false,
          },
        ],
      });
    const database = {
      runAsUser: vi.fn(
        async (
          _userId: string,
          _role: string,
          operation: (client: object) => Promise<unknown>,
        ) => operation({ query }),
      ),
    } as unknown as RlsDatabaseContext;
    const repository = new PostgresStudentLearningRepository(database);

    const plan = await repository.listStudyTopics(userId, 'STUDENT');

    expect(plan.studentObjectiveId).toBe(studentObjectiveId);
    expect(plan.topics).toHaveLength(1);
    // BR-CONTENT-012: a marca "possível" vem do programa do objetivo.
    expect(plan.topics[0]?.possible).toBe(true);
    expect(String(query.mock.calls[3]![0])).toContain('catalog.program_topics');
    expect(String(query.mock.calls[1]![0])).toContain('learning.study_plans');
    expect(query.mock.calls[2]![1]).toEqual([userId, objectiveId]);
  });

  it('sem programa aprovado para o objetivo do plano, não inventa objetivo', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });
    const database = {
      runAsUser: vi.fn(
        async (
          _userId: string,
          _role: string,
          operation: (client: object) => Promise<unknown>,
        ) => operation({ query }),
      ),
    } as unknown as RlsDatabaseContext;
    const repository = new PostgresStudentLearningRepository(database);

    expect(
      await repository.listStudyTopics(
        '00000000-0000-4000-8000-000000000010',
        'STUDENT',
      ),
    ).toEqual({ studentObjectiveId: null, topics: [] });
    expect(query).toHaveBeenCalledTimes(2);
  });
});
