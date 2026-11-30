import { buildLearningPath, type PathTopicInput } from './learning-path.js';
import type { TopicProgress } from './topic-progress.js';

const now = '2026-10-10T12:00:00.000Z';
const t = (id: string, disciplineId: string): PathTopicInput => ({
  id: `${disciplineId}:${id}`,
  topic: id,
  discipline: disciplineId.toUpperCase(),
  disciplineId,
});
const topics = [
  t('a', 'mat'),
  t('b', 'mat'),
  t('c', 'por'),
  t('d', 'mat'),
  t('e', 'por'),
];
const p = (
  topicId: string,
  over: Partial<TopicProgress> = {},
): TopicProgress => ({
  topicId,
  status: 'LEARNING',
  mastery: 0.5,
  sessions: 1,
  reviewStage: 1,
  lastStudiedAt: '2026-10-09T12:00:00.000Z',
  nextReviewAt: '2026-10-11T12:00:00.000Z',
  ...over,
});

describe('buildLearningPath', () => {
  it('agrupa por disciplina mantendo a ordem do plano', () => {
    const path = buildLearningPath({
      topics,
      progress: [],
      inProgressTopicIds: [],
      now,
    });
    expect(path.units.map((u) => u.disciplineId)).toEqual(['mat', 'por']);
    expect(path.units[0]!.nodes.map((n) => n.topicId)).toEqual([
      'mat:a',
      'mat:b',
      'mat:d',
    ]);
  });

  it('só o primeiro assunto não iniciado vira próximo', () => {
    const path = buildLearningPath({
      topics,
      progress: [p('mat:a')],
      inProgressTopicIds: [],
      now,
    });
    const states = path.units.flatMap((u) => u.nodes.map((n) => n.state));
    expect(states).toEqual([
      'STUDIED',
      'NEXT',
      'UPCOMING',
      'UPCOMING',
      'UPCOMING',
    ]);
    expect(path.nextTopicId).toBe('mat:b');
    expect(path.studied).toBe(1);
  });

  it('revisão vencida tem prioridade sobre sessão em andamento e próximo', () => {
    const path = buildLearningPath({
      topics,
      progress: [
        p('mat:a', {
          status: 'MASTERED',
          nextReviewAt: '2026-10-30T00:00:00.000Z',
        }),
        p('por:c', { nextReviewAt: '2026-10-10T08:00:00.000Z' }),
      ],
      inProgressTopicIds: ['mat:b'],
      now,
    });
    const byId = Object.fromEntries(
      path.units.flatMap((u) => u.nodes).map((n) => [n.topicId, n.state]),
    );
    expect(byId).toMatchObject({
      'mat:a': 'MASTERED',
      'mat:b': 'IN_PROGRESS',
      'por:c': 'REVIEW_DUE',
      'mat:d': 'NEXT',
    });
    expect(path.nextTopicId).toBe('por:c');
    expect(path.mastered).toBe(1);
    expect(path.dueReviews).toBe(1);
  });

  it('ignora assuntos repetidos e valida a data', () => {
    const path = buildLearningPath({
      topics: [...topics, topics[0]!],
      progress: [],
      inProgressTopicIds: [],
      now,
    });
    expect(path.total).toBe(5);
    expect(() =>
      buildLearningPath({
        topics,
        progress: [],
        inProgressTopicIds: [],
        now: 'x',
      }),
    ).toThrow('now');
  });
});
