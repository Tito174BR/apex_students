// Plano de estudo da conta: respostas do onboarding + objetivos (cada um com
// foco, matérias, tema) + disciplinas removidas da trilha. Regra pura — o
// backend guarda só o que passa por aqui, então o plano segue a conta em
// qualquer navegador.

import { MAX_OBJECTIVES_BY_PLAN, type SubscriptionPlan } from './objectives.js';
import type { StudyGoalId } from './starter-topics.js';

export const STUDY_GOALS: readonly StudyGoalId[] = [
  'enem',
  'vestibular',
  'concurso',
  'faculdade-pos',
  'tecnico',
  'reforco',
  'livre',
];
export const WEEKLY_HOURS = ['ate3', '3a7', '7a14', 'mais14'] as const;
export const TIME_TO_ACHIEVE = [
  'menos1mes',
  '1a3meses',
  '3a6meses',
  '6a12meses',
  'mais1ano',
] as const;
export const OBJECTIVE_PALETTES = ['sky', 'rose', 'emerald'] as const;

/** Objetivos "a configurar" (marcados no onboarding) também têm teto. */
export const MAX_TOTAL_OBJECTIVES = 20;
const MAX_LIST = 80;
const MAX_TEXT = 160;
const ID_PATTERN = /^[\w:-]{1,64}$/;

export interface StudyPlanAnswers {
  name: string;
  goals: StudyGoalId[];
  primaryGoal: StudyGoalId | null;
  hasTargetGoal: boolean | null;
  targetGoalOption: string | null;
  courseOption: string | null;
  weeklyHours: (typeof WEEKLY_HOURS)[number] | null;
  timeToAchieve: (typeof TIME_TO_ACHIEVE)[number] | null;
  focusOption: string | null;
  subjects: string[];
  subjectTopics: Record<string, string[]>;
}

export interface StudyPlanObjective {
  id: string;
  goal: StudyGoalId;
  focusId: string | null;
  focusLabel: string;
  subjects: string[];
  subjectTopics: Record<string, string[]>;
  configured: boolean;
  palette: (typeof OBJECTIVE_PALETTES)[number];
  createdAt: string;
}

export interface StudyPlan {
  answers: StudyPlanAnswers;
  objectives: StudyPlanObjective[];
  excludedDisciplines: Record<string, string[]>;
  activeObjectiveId: string | null;
}

class PlanError extends Error {}

function fail(message: string): never {
  throw new PlanError(message);
}

export function isStudyPlanError(error: unknown): boolean {
  return error instanceof PlanError;
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail(`${field} inválido.`);
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, field: string, max = MAX_TEXT): string {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > max)
    fail(`${field} inválido.`);
  return value.trim();
}

function optionalId(value: unknown, field: string): string | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    fail(`${field} inválido.`);
  }
  return value;
}

function oneOf<T extends string>(
  value: unknown,
  options: readonly T[],
  field: string,
): T {
  if (typeof value !== 'string' || !options.includes(value as T)) {
    fail(`${field} inválido.`);
  }
  return value as T;
}

function optionalOneOf<T extends string>(
  value: unknown,
  options: readonly T[],
  field: string,
): T | null {
  return value == null ? null : oneOf(value, options, field);
}

function idList(value: unknown, field: string): string[] {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > MAX_LIST)
    fail(`${field} inválido.`);
  return [
    ...new Set(
      value.map(
        (item) => optionalId(item, field) ?? fail(`${field} inválido.`),
      ),
    ),
  ];
}

function idListMap(value: unknown, field: string): Record<string, string[]> {
  if (value == null) return {};
  const entries = Object.entries(record(value, field));
  if (entries.length > MAX_LIST) fail(`${field} inválido.`);
  return Object.fromEntries(
    entries.map(([key, list]) => [
      optionalId(key, field) ?? fail(`${field} inválido.`),
      idList(list, field),
    ]),
  );
}

function answersFrom(value: unknown): StudyPlanAnswers {
  const raw = record(value, 'Respostas do onboarding');
  const goals = idList(raw.goals, 'Objetivos').map((goal) =>
    oneOf(goal, STUDY_GOALS, 'Objetivo'),
  );
  return {
    name: text(raw.name, 'Nome', 120),
    goals,
    primaryGoal: optionalOneOf(
      raw.primaryGoal,
      STUDY_GOALS,
      'Objetivo principal',
    ),
    hasTargetGoal:
      typeof raw.hasTargetGoal === 'boolean' ? raw.hasTargetGoal : null,
    targetGoalOption: optionalId(raw.targetGoalOption, 'Prova'),
    courseOption: optionalId(raw.courseOption, 'Curso'),
    weeklyHours: optionalOneOf(
      raw.weeklyHours,
      WEEKLY_HOURS,
      'Horas por semana',
    ),
    timeToAchieve: optionalOneOf(raw.timeToAchieve, TIME_TO_ACHIEVE, 'Prazo'),
    focusOption: optionalId(raw.focusOption, 'Concurso'),
    subjects: idList(raw.subjects, 'Matérias'),
    subjectTopics: idListMap(raw.subjectTopics, 'Assuntos'),
  };
}

function objectiveFrom(value: unknown): StudyPlanObjective {
  const raw = record(value, 'Objetivo');
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : '';
  return {
    id: optionalId(raw.id, 'Objetivo') ?? fail('Objetivo sem id.'),
    goal: oneOf(raw.goal, STUDY_GOALS, 'Tipo do objetivo'),
    focusId: optionalId(raw.focusId, 'Foco do objetivo'),
    focusLabel: text(raw.focusLabel, 'Nome do foco'),
    subjects: idList(raw.subjects, 'Matérias'),
    subjectTopics: idListMap(raw.subjectTopics, 'Assuntos'),
    configured: raw.configured === true,
    palette:
      raw.palette == null
        ? 'sky'
        : oneOf(raw.palette, OBJECTIVE_PALETTES, 'Tema do objetivo'),
    createdAt: Number.isNaN(Date.parse(createdAt))
      ? new Date(0).toISOString()
      : new Date(createdAt).toISOString(),
  };
}

/**
 * Valida e normaliza o plano enviado pelo cliente. O primeiro objetivo é o
 * principal e precisa estar configurado; objetivos configurados respeitam o
 * limite da assinatura (os "a configurar" não contam até ganharem plano).
 */
export function normalizeStudyPlan(
  input: unknown,
  subscription: SubscriptionPlan = 'free',
): StudyPlan {
  const raw = record(input, 'Plano');
  if (!Array.isArray(raw.objectives) || raw.objectives.length === 0) {
    fail('O plano precisa de pelo menos um objetivo.');
  }
  if (raw.objectives.length > MAX_TOTAL_OBJECTIVES) {
    fail('Objetivos demais nesse plano.');
  }
  const objectives = raw.objectives.map(objectiveFrom);
  if (new Set(objectives.map((o) => o.id)).size !== objectives.length) {
    fail('Objetivos repetidos no plano.');
  }
  if (!objectives[0]!.configured) {
    fail('O objetivo principal precisa estar configurado.');
  }
  const limit = MAX_OBJECTIVES_BY_PLAN[subscription];
  if (objectives.filter((o) => o.configured).length > limit) {
    fail(
      `Seu plano permite até ${limit} objetivos configurados ao mesmo tempo.`,
    );
  }
  const ids = new Set(objectives.map((o) => o.id));
  const excluded = idListMap(raw.excludedDisciplines, 'Disciplinas removidas');
  const activeObjectiveId = optionalId(raw.activeObjectiveId, 'Objetivo ativo');
  return {
    answers: answersFrom(raw.answers),
    objectives,
    // Disciplinas de objetivo que não existe mais são descartadas.
    excludedDisciplines: Object.fromEntries(
      Object.entries(excluded).filter(([id]) => ids.has(id)),
    ),
    activeObjectiveId:
      activeObjectiveId && ids.has(activeObjectiveId)
        ? activeObjectiveId
        : null,
  };
}
