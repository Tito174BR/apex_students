// Conteúdos em comum entre objetivos estudados ao mesmo tempo (ex.: dois
// concursos de TI que cobram Kubernetes). O progresso é guardado por assunto,
// então estudar uma vez vale pra todos os objetivos que o contêm — esta regra
// só aponta onde isso acontece. Pura: recebe os assuntos de cada objetivo.

export interface ObjectiveTopics {
  objectiveId: string;
  topicIds: readonly string[];
}

export interface SharedTopic {
  topicId: string;
  /** Objetivos que têm esse assunto, na ordem em que foram informados. */
  objectiveIds: string[];
}

export interface ObjectiveOverlap {
  objectiveIds: [string, string];
  count: number;
}

export interface SharedTopicsResult {
  shared: SharedTopic[];
  /** Quantos assuntos cada par de objetivos tem em comum (só pares com algum). */
  pairs: ObjectiveOverlap[];
}

export function findSharedTopics(
  objectives: readonly ObjectiveTopics[],
): SharedTopicsResult {
  const ids = objectives.map((o) => o.objectiveId);
  if (new Set(ids).size !== ids.length) {
    throw new Error('objective ids must be unique');
  }

  // Ordem do primeiro objetivo que contém o assunto (estável pra exibir).
  const owners = new Map<string, string[]>();
  for (const { objectiveId, topicIds } of objectives) {
    for (const topicId of new Set(topicIds)) {
      const list = owners.get(topicId) ?? [];
      list.push(objectiveId);
      owners.set(topicId, list);
    }
  }

  const shared = [...owners.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([topicId, objectiveIds]) => ({ topicId, objectiveIds }));

  const pairs: ObjectiveOverlap[] = [];
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const a = ids[i]!;
      const b = ids[j]!;
      const count = shared.filter(
        (t) => t.objectiveIds.includes(a) && t.objectiveIds.includes(b),
      ).length;
      if (count) pairs.push({ objectiveIds: [a, b], count });
    }
  }

  return { shared, pairs };
}
