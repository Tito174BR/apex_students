export type StudyGoalId =
  | 'enem'
  | 'vestibular'
  | 'concurso'
  | 'faculdade-pos'
  | 'tecnico'
  | 'reforco'
  | 'livre';

export type CourseArea = 'exatas' | 'biologicas' | 'humanas' | 'tecnico';

export interface CatalogTopic {
  id: string;
  label: string;
  /** BR-CONTENT-012: assunto marcado como possível no programa. */
  possible?: true;
}

export interface DisciplineCatalog {
  [disciplineId: string]: { label: string; topics: readonly CatalogTopic[] };
}

// Assuntos do ENEM vêm com o id do catálogo do onboarding; aqui eles apontam
// pra disciplina/assunto equivalente no catálogo de disciplinas.
export interface EnemTopicRef {
  disciplineId: string;
  topicId: string;
}

export interface StarterTopicSources {
  disciplines: DisciplineCatalog;
  enemTopics: Readonly<Record<string, EnemTopicRef>>;
  // Área do ENEM marcada sem assunto específico -> disciplinas da área.
  enemAreas: Readonly<Record<string, readonly string[]>>;
  // Disciplinas de partida por objetivo/área quando o onboarding não coleta
  // matérias (vestibular, concurso, faculdade, técnico).
  defaults: {
    school: readonly string[];
    concurso: readonly string[];
    courseAreas: Readonly<Record<CourseArea, readonly string[]>>;
    noCourse: readonly string[];
  };
}

export interface StarterPlanInput {
  goal: StudyGoalId;
  courseArea?: CourseArea | null;
  /**
   * Disciplinas do foco do objetivo — grade do curso (técnico/faculdade) ou
   * conteúdo programático do concurso. Tem prioridade sobre os padrões.
   */
  courseDisciplineIds?: readonly string[] | null;
  /** Disciplinas que o estudante tirou da trilha. */
  excludedDisciplineIds?: readonly string[];
  subjects?: readonly string[];
  enemSelections?: Readonly<Record<string, readonly string[]>>;
}

export interface StarterTopic {
  id: string;
  topic: string;
  discipline: string;
  disciplineId: string;
  possible?: true;
}

export const MAX_STARTER_TOPICS = 10;

/**
 * Monta os assuntos de início do plano (assunto + disciplina) a partir do que
 * o onboarding coletou. Não existe histórico de sessões ainda: isso é por
 * onde o plano começa, na ordem do currículo de cada disciplina.
 *
 * - ENEM: os assuntos marcados; área sem assunto marcado vira o primeiro
 *   assunto de cada disciplina da área.
 * - Reforço/livre: os dois primeiros assuntos de cada disciplina escolhida.
 * - Vestibular, concurso, faculdade e técnico: disciplinas de partida
 *   definidas por objetivo/área do curso, um assunto de cada.
 */
export function selectStarterTopics(
  input: StarterPlanInput,
  sources: StarterTopicSources,
): StarterTopic[] {
  const picks: Array<[disciplineId: string, topicId: string]> = [];

  const firstTopics = (
    disciplineIds: readonly string[],
    perDiscipline: number,
  ): void => {
    for (const disciplineId of disciplineIds) {
      const topics = sources.disciplines[disciplineId]?.topics ?? [];
      for (const topic of topics.slice(0, perDiscipline))
        picks.push([disciplineId, topic.id]);
    }
  };

  switch (input.goal) {
    case 'enem': {
      const selections = Object.entries(input.enemSelections ?? {});
      if (!selections.length) {
        firstTopics(sources.defaults.school, 1);
        break;
      }
      for (const [areaId, topicIds] of selections) {
        if (!topicIds.length) {
          firstTopics(sources.enemAreas[areaId] ?? [], 1);
          continue;
        }
        for (const topicId of topicIds) {
          const ref = sources.enemTopics[topicId];
          if (ref) picks.push([ref.disciplineId, ref.topicId]);
        }
      }
      break;
    }
    case 'reforco':
    case 'livre':
      firstTopics(
        input.subjects?.length ? input.subjects : sources.defaults.school,
        2,
      );
      break;
    case 'vestibular':
      firstTopics(sources.defaults.school, 1);
      break;
    case 'concurso':
      // Cargo com conteúdo programático próprio usa o dele.
      firstTopics(
        input.courseDisciplineIds?.length
          ? input.courseDisciplineIds
          : sources.defaults.concurso,
        1,
      );
      break;
    case 'faculdade-pos':
    case 'tecnico': {
      // Curso com currículo próprio: um assunto de cada disciplina (são
      // várias); sem currículo, as disciplinas de partida da área, dois de cada.
      if (input.courseDisciplineIds?.length) {
        firstTopics(input.courseDisciplineIds, 1);
        break;
      }
      const area =
        input.courseArea ?? (input.goal === 'tecnico' ? 'tecnico' : null);
      firstTopics(
        area ? sources.defaults.courseAreas[area] : sources.defaults.noCourse,
        2,
      );
      break;
    }
  }

  const excluded = new Set(input.excludedDisciplineIds ?? []);
  const seen = new Set<string>();
  const result: StarterTopic[] = [];
  for (const [disciplineId, topicId] of picks) {
    const discipline = sources.disciplines[disciplineId];
    const topic = discipline?.topics.find((t) => t.id === topicId);
    // UI identity keeps discipline context; persistence adapters extract the
    // final segment, which is the canonical catalog topic UUID.
    const id = `${disciplineId}:${topicId}`;
    if (!discipline || !topic || seen.has(id) || excluded.has(disciplineId))
      continue;
    seen.add(id);
    result.push({
      id,
      topic: topic.label,
      discipline: discipline.label,
      disciplineId,
    });
    if (result.length === MAX_STARTER_TOPICS) break;
  }
  return result;
}
