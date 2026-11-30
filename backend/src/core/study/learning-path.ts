// Trilha de um objetivo: os assuntos do plano, na ordem do plano, agrupados
// por disciplina (cada disciplina é uma "unidade") e com o estado de cada
// assunto derivado do progresso. Regra pura — quem chama informa o plano, o
// progresso salvo, as sessões em andamento e o "agora".

import type { TopicProgress } from './topic-progress.js';

export interface PathTopicInput {
  id: string;
  topic: string;
  discipline: string;
  disciplineId: string;
}

export type PathNodeState =
  'MASTERED' | 'REVIEW_DUE' | 'IN_PROGRESS' | 'STUDIED' | 'NEXT' | 'UPCOMING';

export interface PathNode {
  topicId: string;
  topic: string;
  state: PathNodeState;
  mastery: number;
  reviewStage: number;
  nextReviewAt: string | null;
}

export interface PathUnit {
  disciplineId: string;
  discipline: string;
  nodes: PathNode[];
  /** Assuntos da unidade já estudados ao menos uma vez. */
  studied: number;
}

export interface LearningPath {
  units: PathUnit[];
  total: number;
  studied: number;
  mastered: number;
  dueReviews: number;
  /** O que fazer agora: revisão vencida > sessão em andamento > próximo da fila. */
  nextTopicId: string | null;
}

export interface LearningPathInput {
  topics: readonly PathTopicInput[];
  progress: readonly TopicProgress[];
  inProgressTopicIds: readonly string[];
  now: string;
}

export function buildLearningPath(input: LearningPathInput): LearningPath {
  const now = Date.parse(input.now);
  if (Number.isNaN(now)) throw new Error('now must be an ISO date');

  const progressById = new Map(input.progress.map((p) => [p.topicId, p]));
  const inProgress = new Set(input.inProgressTopicIds);
  const seen = new Set<string>();
  const units = new Map<string, PathUnit>();
  let nextAssigned = false;

  for (const topic of input.topics) {
    if (seen.has(topic.id)) continue;
    seen.add(topic.id);

    const progress = progressById.get(topic.id);
    let state = stateOf(progress, inProgress.has(topic.id), now);
    // Só o primeiro assunto ainda não começado vira "próximo".
    if (state === 'UPCOMING' && !nextAssigned) {
      state = 'NEXT';
      nextAssigned = true;
    }

    const unit = units.get(topic.disciplineId) ?? {
      disciplineId: topic.disciplineId,
      discipline: topic.discipline,
      nodes: [],
      studied: 0,
    };
    unit.nodes.push({
      topicId: topic.id,
      topic: topic.topic,
      state,
      mastery: progress?.mastery ?? 0,
      reviewStage: progress?.reviewStage ?? 0,
      nextReviewAt: progress?.nextReviewAt ?? null,
    });
    if (progress && progress.sessions > 0) unit.studied += 1;
    units.set(topic.disciplineId, unit);
  }

  const nodes = [...units.values()].flatMap((u) => u.nodes);
  const pick = (state: PathNodeState) =>
    nodes.find((n) => n.state === state)?.topicId;

  return {
    units: [...units.values()],
    total: nodes.length,
    studied: [...units.values()].reduce((sum, u) => sum + u.studied, 0),
    mastered: nodes.filter((n) => n.state === 'MASTERED').length,
    dueReviews: nodes.filter((n) => n.state === 'REVIEW_DUE').length,
    nextTopicId:
      pick('REVIEW_DUE') ?? pick('IN_PROGRESS') ?? pick('NEXT') ?? null,
  };
}

function stateOf(
  progress: TopicProgress | undefined,
  inProgress: boolean,
  now: number,
): PathNodeState {
  if (inProgress) return 'IN_PROGRESS';
  if (!progress || progress.sessions === 0) return 'UPCOMING';
  if (
    progress.nextReviewAt !== null &&
    Date.parse(progress.nextReviewAt) <= now
  ) {
    return 'REVIEW_DUE';
  }
  return progress.status === 'MASTERED' ? 'MASTERED' : 'STUDIED';
}
