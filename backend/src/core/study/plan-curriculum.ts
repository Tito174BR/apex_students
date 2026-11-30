// Currículo completo de um plano (a "trilha" inteira): todas as disciplinas
// do objetivo/curso, cada uma com todos os seus assuntos em ordem de
// currículo. Os assuntos de início (starter-topics.ts) são só a porta de
// entrada — aqui está o caminho todo. Regra pura.

import {
  selectStarterTopics,
  type StarterPlanInput,
  type StarterTopic,
  type StarterTopicSources,
} from './starter-topics.js';

export interface CurriculumUnit {
  disciplineId: string;
  discipline: string;
  topics: StarterTopic[];
}

export interface Curriculum {
  units: CurriculumUnit[];
  /** Disciplinas do plano que o estudante removeu (pra poder restaurar). */
  excluded: { disciplineId: string; discipline: string }[];
}

/** Disciplinas que compõem o plano, antes de qualquer remoção. */
export function planDisciplineIds(
  input: StarterPlanInput,
  sources: StarterTopicSources,
): string[] {
  switch (input.goal) {
    case 'enem':
      return Object.values(sources.enemAreas).flat();
    case 'reforco':
    case 'livre':
      return [
        ...(input.subjects?.length ? input.subjects : sources.defaults.school),
      ];
    case 'vestibular':
      return [...sources.defaults.school];
    case 'concurso':
      return [
        ...(input.courseDisciplineIds?.length
          ? input.courseDisciplineIds
          : sources.defaults.concurso),
      ];
    case 'faculdade-pos':
    case 'tecnico': {
      if (input.courseDisciplineIds?.length)
        return [...input.courseDisciplineIds];
      const area =
        input.courseArea ?? (input.goal === 'tecnico' ? 'tecnico' : null);
      return [
        ...(area
          ? sources.defaults.courseAreas[area]
          : sources.defaults.noCourse),
      ];
    }
  }
}

export function buildCurriculum(
  input: StarterPlanInput,
  sources: StarterTopicSources,
): Curriculum {
  // As disciplinas por onde o plano começa vêm primeiro, depois o resto.
  const starters = selectStarterTopics(
    { ...input, excludedDisciplineIds: [] },
    sources,
  );
  const ordered = [
    ...new Set([
      ...starters.map((t) => t.disciplineId),
      ...planDisciplineIds(input, sources),
    ]),
  ].filter((id) => sources.disciplines[id]);

  const excludedIds = new Set(input.excludedDisciplineIds ?? []);
  const kept = ordered.filter((id) => !excludedIds.has(id));
  if (!kept.length) {
    throw new Error('at least one discipline must remain in the plan');
  }

  return {
    units: kept.map((disciplineId) => {
      const discipline = sources.disciplines[disciplineId]!;
      return {
        disciplineId,
        discipline: discipline.label,
        topics: discipline.topics.map((topic) => ({
          id: `${disciplineId}:${topic.id}`,
          topic: topic.label,
          discipline: discipline.label,
          disciplineId,
          ...(topic.possible ? { possible: true as const } : {}),
        })),
      };
    }),
    excluded: ordered
      .filter((id) => excludedIds.has(id))
      .map((disciplineId) => ({
        disciplineId,
        discipline: sources.disciplines[disciplineId]!.label,
      })),
  };
}
