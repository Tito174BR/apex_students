// Respostas do cadastro (BR-STUDY-008): o backend só guarda em
// `student_profiles.preferences` o que passa por aqui. Os ids são os mesmos do
// cadastro no frontend (`stores/onboarding.ts`). Regra pura.

export const STUDY_GOALS = [
  'enem',
  'vestibular',
  'concurso',
  'faculdade-pos',
  'tecnico',
  'reforco',
  'livre',
] as const;
export const WEEKLY_HOURS = ['ate3', '3a7', '7a14', 'mais14'] as const;
export const TIME_TO_ACHIEVE = [
  'menos1mes',
  '1a3meses',
  '3a6meses',
  '6a12meses',
  'mais1ano',
] as const;

export type StudyGoal = (typeof STUDY_GOALS)[number];

/** Nome do objetivo de estudo criado a partir do objetivo principal. */
export const STUDY_GOAL_LABEL: Record<StudyGoal, string> = {
  enem: 'ENEM',
  vestibular: 'Vestibular',
  concurso: 'Concurso público',
  'faculdade-pos': 'Faculdade ou pós-graduação',
  tecnico: 'Curso técnico',
  reforco: 'Reforço escolar',
  livre: 'Estudo livre',
};

export interface OnboardingAnswers {
  name: string;
  goals: StudyGoal[];
  primaryGoal: StudyGoal | null;
  hasTargetGoal: boolean | null;
  targetGoalOption: string | null;
  courseOption: string | null;
  weeklyHours: (typeof WEEKLY_HOURS)[number] | null;
  timeToAchieve: (typeof TIME_TO_ACHIEVE)[number] | null;
  focusOption: string | null;
  subjects: string[];
  subjectTopics: Record<string, string[]>;
}

const MAX_LIST = 80;
const ID_PATTERN = /^[\w.:-]{1,64}$/;

function fail(field: string): never {
  throw new Error(`${field} is invalid`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function optionalId(value: unknown, field: string): string | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) fail(field);
  return value;
}

function optionalOneOf<T extends string>(
  value: unknown,
  options: readonly T[],
  field: string,
): T | null {
  if (value == null) return null;
  if (!options.includes(value as T)) fail(field);
  return value as T;
}

function idList(value: unknown, field: string): string[] {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > MAX_LIST) fail(field);
  return [
    ...new Set(value.map((item) => optionalId(item, field) ?? fail(field))),
  ];
}

function idListMap(value: unknown, field: string): Record<string, string[]> {
  if (value == null) return {};
  if (!isRecord(value)) fail(field);
  const entries = Object.entries(value);
  if (entries.length > MAX_LIST) fail(field);
  return Object.fromEntries(
    entries.map(([key, list]) => [
      optionalId(key, field) ?? fail(field),
      idList(list, field),
    ]),
  );
}

/**
 * Valida e normaliza as respostas. Campos desconhecidos são descartados e o
 * objetivo principal sempre faz parte da lista de objetivos.
 */
export function normalizeOnboardingAnswers(input: unknown): OnboardingAnswers {
  if (!isRecord(input)) fail('preferences');
  const primaryGoal = optionalOneOf(
    input.primaryGoal,
    STUDY_GOALS,
    'primaryGoal',
  );
  const goals = idList(input.goals, 'goals').map(
    (goal) => optionalOneOf(goal, STUDY_GOALS, 'goals') ?? fail('goals'),
  );
  if (primaryGoal && !goals.includes(primaryGoal)) goals.unshift(primaryGoal);
  if (
    input.name != null &&
    (typeof input.name !== 'string' || input.name.length > 120)
  ) {
    fail('name');
  }

  return {
    name: typeof input.name === 'string' ? input.name.trim() : '',
    goals,
    primaryGoal,
    hasTargetGoal:
      typeof input.hasTargetGoal === 'boolean' ? input.hasTargetGoal : null,
    targetGoalOption: optionalId(input.targetGoalOption, 'targetGoalOption'),
    courseOption: optionalId(input.courseOption, 'courseOption'),
    weeklyHours: optionalOneOf(input.weeklyHours, WEEKLY_HOURS, 'weeklyHours'),
    timeToAchieve: optionalOneOf(
      input.timeToAchieve,
      TIME_TO_ACHIEVE,
      'timeToAchieve',
    ),
    focusOption: optionalId(input.focusOption, 'focusOption'),
    subjects: idList(input.subjects, 'subjects'),
    subjectTopics: idListMap(input.subjectTopics, 'subjectTopics'),
  };
}
