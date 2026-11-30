import type { SubscriptionPlan } from '../../core/subscription/plan-catalog.js';
import type {
  OnboardingCatalogRepository,
  PublishedProgram,
} from '../../core/ports/onboarding-catalog-repository.js';
import {
  selectStarterTopics,
  type CourseArea,
  type DisciplineCatalog,
  type StarterPlanInput,
  type StarterTopicSources,
  type StudyGoalId,
} from '../../core/study/starter-topics.js';
import {
  buildCurriculum,
  planDisciplineIds,
} from '../../core/study/plan-curriculum.js';
import { findSharedTopics } from '../../core/study/shared-topics.js';
import {
  PERSONAL_FOCUS,
  validateNewObjective,
  type ObjectiveRef,
} from '../../core/study/objectives.js';

export interface CatalogOption {
  id: string;
  label: string;
  group?: string;
  /** BR-CONTENT-011: programa com conteúdo ainda incompleto. */
  partial?: true;
}

export interface SubjectTopics {
  id: string;
  label: string;
  topics: CatalogOption[];
}

export interface StarterTopicsInput {
  goal: StudyGoalId;
  focusId: string | null;
  subjects: string[];
  subjectTopics: Record<string, string[]>;
  excludedDisciplineIds: string[];
}

export class CatalogUnavailableError extends Error {}

export class OnboardingService {
  constructor(
    private readonly repository: OnboardingCatalogRepository | null,
  ) {}

  async examTargets(goal: string): Promise<CatalogOption[]> {
    const programs = await this.load();
    return programs
      .filter((program) => program.goal === goal)
      .map(programOption);
  }

  async courses(level?: string): Promise<CatalogOption[]> {
    const programs = await this.load();
    return programs
      .filter(
        (program) =>
          (program.goal === 'tecnico' || program.goal === 'faculdade-pos') &&
          (!level || program.level === level),
      )
      .map(programOption);
  }

  async concursoGrades(): Promise<CatalogOption[]> {
    return (await this.load())
      .filter((program) => program.goal === 'concurso')
      .map(programOption);
  }

  async enemSubjects(): Promise<SubjectTopics[]> {
    const program = defaultProgram(await this.load(), 'enem');
    if (!program) return [];
    return program.subjects.map((subject) => ({
      id: subjectKey(subject.code),
      label: subject.name,
      topics: subject.topics.map((topic) => ({
        id: topic.id,
        label: topic.name,
      })),
    }));
  }

  async subjects(goal: StudyGoalId): Promise<CatalogOption[]> {
    const seen = new Set<string>();
    return (await this.load())
      .filter((program) => program.goal === goal)
      .flatMap((program) => program.subjects)
      .filter((subject) => {
        const key = subjectKey(subject.code);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((subject) => ({
        id: subjectKey(subject.code),
        label: subject.name,
      }));
  }

  async starterTopics(input: StarterTopicsInput) {
    const catalog = buildRuntimeCatalog(await this.load());
    ensureUsableCatalog(catalog.sources);
    const plan = toPlanInput(input, catalog);
    ensurePlanAvailable(plan, catalog.sources);
    return selectStarterTopics(plan, catalog.sources);
  }

  async curriculum(input: StarterTopicsInput) {
    const catalog = buildRuntimeCatalog(await this.load());
    ensureUsableCatalog(catalog.sources);
    const plan = toPlanInput(input, catalog);
    ensurePlanAvailable(plan, catalog.sources);
    return buildCurriculum(plan, catalog.sources);
  }

  async sharedTopics(objectives: Array<StarterTopicsInput & { id: string }>) {
    const catalog = buildRuntimeCatalog(await this.load());
    ensureUsableCatalog(catalog.sources);
    const curricula = objectives.map((objective) => ({
      objectiveId: objective.id,
      units: curriculumFor(objective, catalog).units,
    }));
    const result = findSharedTopics(
      curricula.map(({ objectiveId, units }) => ({
        objectiveId,
        topicIds: units.flatMap((unit) => unit.topics.map((topic) => topic.id)),
      })),
    );
    const topics = new Map(
      curricula.flatMap(({ units }) =>
        units.flatMap((unit) =>
          unit.topics.map((topic) => [topic.id, topic] as const),
        ),
      ),
    );
    return {
      shared: result.shared.map((item) => ({
        ...item,
        topic: topics.get(item.topicId)?.topic ?? item.topicId,
        discipline: topics.get(item.topicId)?.discipline ?? '',
      })),
      pairs: result.pairs,
    };
  }

  async validateObjective(input: {
    existing: ObjectiveRef[];
    candidate: ObjectiveRef;
    plan: SubscriptionPlan;
  }) {
    const { goal, focusId } = input.candidate;
    // Conteúdo próprio (livre/reforço, BR-PERSONAL-009) usa foco reservado, fora do catálogo.
    const personal =
      focusId === PERSONAL_FOCUS && (goal === 'livre' || goal === 'reforco');
    if (focusId && !personal) {
      const exists = (await this.load()).some(
        (program) =>
          (program.id === focusId || program.code === focusId) &&
          program.goal === goal,
      );
      if (!exists) {
        return {
          ok: false as const,
          reason: 'UNKNOWN_FOCUS' as const,
          message: 'Essa opção não existe no catálogo publicado.',
        };
      }
    }
    return validateNewObjective(input.existing, input.candidate, input.plan);
  }

  private async load(): Promise<PublishedProgram[]> {
    if (!this.repository) return [];
    return this.repository.loadPublishedCatalog();
  }
}

function programOption(program: PublishedProgram): CatalogOption {
  return {
    id: program.code,
    label: program.name,
    ...(program.group ? { group: program.group } : {}),
    ...(program.partial ? { partial: true as const } : {}),
  };
}

function defaultProgram(
  programs: PublishedProgram[],
  goal: StudyGoalId,
): PublishedProgram | undefined {
  return programs.find((program) => program.goal === goal && program.isDefault);
}

interface RuntimeCatalog {
  sources: StarterTopicSources;
  programs: PublishedProgram[];
  subjectAliases: Map<string, string>;
}

function buildRuntimeCatalog(programs: PublishedProgram[]): RuntimeCatalog {
  const disciplines: DisciplineCatalog = {};
  const subjectAliases = new Map<string, string>();
  for (const program of programs) {
    for (const subject of program.subjects) {
      const disciplineId = subjectKey(subject.code);
      disciplines[disciplineId] = {
        label: subject.name,
        topics: subject.topics.map((topic) => ({
          id: topic.id,
          label: topic.name,
          ...(topic.possible ? { possible: true as const } : {}),
        })),
      };
      subjectAliases.set(normalize(subject.id), disciplineId);
      subjectAliases.set(normalize(subject.code), disciplineId);
      subjectAliases.set(normalize(subject.name), disciplineId);
    }
  }
  const enem = defaultProgram(programs, 'enem');
  const school = enem ?? defaultProgram(programs, 'vestibular');
  const concurso = defaultProgram(programs, 'concurso');
  const noCourse = defaultProgram(programs, 'faculdade-pos');
  const enemTopics: Record<string, { disciplineId: string; topicId: string }> =
    {};
  const enemAreas: Record<string, string[]> = {};
  for (const subject of enem?.subjects ?? []) {
    const disciplineId = subjectKey(subject.code);
    enemAreas[disciplineId] = [disciplineId];
    for (const topic of subject.topics) {
      enemTopics[topic.id] = { disciplineId, topicId: topic.id };
    }
  }
  const courseAreas = Object.fromEntries(
    (['exatas', 'biologicas', 'humanas', 'tecnico'] as CourseArea[]).map(
      (area) => [
        area,
        programs
          .find((program) => program.isDefault && program.area === area)
          ?.subjects.map((subject) => subjectKey(subject.code)) ?? [],
      ],
    ),
  ) as Record<CourseArea, string[]>;
  return {
    programs,
    subjectAliases,
    sources: {
      disciplines,
      enemTopics,
      enemAreas,
      defaults: {
        school:
          school?.subjects.map((subject) => subjectKey(subject.code)) ?? [],
        concurso:
          concurso?.subjects.map((subject) => subjectKey(subject.code)) ?? [],
        courseAreas,
        noCourse:
          noCourse?.subjects.map((subject) => subjectKey(subject.code)) ?? [],
      },
    },
  };
}

function toPlanInput(
  input: StarterTopicsInput,
  catalog: RuntimeCatalog,
): StarterPlanInput {
  const focus = catalog.programs.find(
    (program) =>
      program.goal === input.goal &&
      (program.id === input.focusId || program.code === input.focusId),
  );
  if (input.focusId && !focus) {
    throw new Error('focus does not exist in the published catalog');
  }
  return {
    goal: input.goal,
    courseArea: focus?.area ?? null,
    courseDisciplineIds:
      focus?.subjects.map((subject) => subjectKey(subject.code)) ?? null,
    subjects: input.subjects
      .map((subject) => catalog.subjectAliases.get(normalize(subject)))
      .filter((subject): subject is string => Boolean(subject)),
    enemSelections: input.subjectTopics,
    excludedDisciplineIds: input.excludedDisciplineIds,
  };
}

function ensureUsableCatalog(sources: StarterTopicSources): void {
  if (!Object.keys(sources.disciplines).length) {
    throw new CatalogUnavailableError('no approved catalog is available');
  }
}

function ensurePlanAvailable(
  input: StarterPlanInput,
  sources: StarterTopicSources,
): void {
  if (!planDisciplineIds(input, sources).length) {
    throw new CatalogUnavailableError(
      `no approved catalog is available for goal ${input.goal}`,
    );
  }
}

function curriculumFor(input: StarterTopicsInput, catalog: RuntimeCatalog) {
  const plan = toPlanInput(input, catalog);
  ensurePlanAvailable(plan, catalog.sources);
  return buildCurriculum(plan, catalog.sources);
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function subjectKey(code: string): string {
  return code.toLowerCase();
}
