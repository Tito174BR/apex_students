import type { AccountRole } from '../ports/auth-repository.js';
import { UUID_PATTERN } from '../shared/uuid.js';
import type { CourseArea, StudyGoalId } from '../study/starter-topics.js';

export const CONTENT_AUTHORITIES = [
  'OFFICIAL',
  'ACADEMIC',
  'INSTITUTIONAL',
  'EDITORIAL',
  'COMMUNITY',
  'UNKNOWN',
] as const;
export type ContentAuthority = (typeof CONTENT_AUTHORITIES)[number];

export interface CatalogImportProposal {
  researcher: string;
  source: {
    url: string;
    title: string;
    authority: ContentAuthority;
  };
  program: {
    code: string;
    name: string;
    goal: StudyGoalId;
    level?: 'tecnico' | 'superior';
    group?: string;
    area?: CourseArea;
    examBlueprintId?: string;
    /** Blueprint novo, criado só quando um humano aprova a fonte OFFICIAL. */
    examBlueprint?: ExamBlueprintProposal;
    isDefault: boolean;
    /** BR-CONTENT-011: PARTIAL quando o programa ainda não cobre todo o conteúdo do concurso. */
    coverage?: ProgramCoverage;
  };
  subjects: Array<{
    code: string;
    name: string;
    topics: Array<{
      code: string;
      name: string;
      /** BR-CONTENT-012: aposta (ex.: atualidades), não conteúdo confirmado do programa. */
      possible?: true;
      concepts?: Array<{ code: string; name: string; description?: string }>;
    }>;
  }>;
  provenance: CatalogProvenance;
}

/** BR-CONTENT-007: quem montou a proposta. `AI_RESEARCH` = pesquisa automática; só entra em REVIEW. */
export const CATALOG_PROVENANCES = ['HUMAN_RESEARCH', 'AI_RESEARCH'] as const;
export type CatalogProvenance = (typeof CATALOG_PROVENANCES)[number];

export const PROGRAM_COVERAGES = ['COMPLETE', 'PARTIAL'] as const;
export type ProgramCoverage = (typeof PROGRAM_COVERAGES)[number];

export interface ExamBlueprintProposal {
  examCode: string;
  examName: string;
  edition: number;
  validFrom: string;
  validUntil?: string;
}

export function canSubmitCatalogResearch(role: AccountRole): boolean {
  return role === 'REVIEWER' || role === 'ADMIN';
}

export type CatalogReviewDecision = 'APPROVED' | 'REJECTED';

export const CATALOG_IMPORT_STATUSES = [
  'REVIEW',
  'APPROVED',
  'REJECTED',
  'ARCHIVED',
] as const;
export type CatalogImportStatus = (typeof CATALOG_IMPORT_STATUSES)[number];
export const CATALOG_REVIEW_PAGE_SIZE = 50;
const CATALOG_REVIEW_SEARCH_MAX = 100;

/** Filtro da fila de curadoria: status (padrão REVIEW), página >= 1 e busca sem acento. */
export function validateCatalogReviewQuery(input: {
  status?: unknown;
  page?: unknown;
  search?: unknown;
}): { status: CatalogImportStatus; page: number; search: string | null } {
  const status =
    input.status === undefined || input.status === '' ? 'REVIEW' : input.status;
  if (!CATALOG_IMPORT_STATUSES.includes(status as CatalogImportStatus)) {
    throw new Error('invalid catalog import status');
  }
  const page =
    input.page === undefined || input.page === '' ? 1 : Number(input.page);
  if (!Number.isInteger(page) || page < 1 || page > 10_000) {
    throw new Error('page must be a positive integer');
  }
  if (input.search !== undefined && typeof input.search !== 'string') {
    throw new Error('search must be text');
  }
  const search = foldForSearch(input.search ?? '');
  if (search.length > CATALOG_REVIEW_SEARCH_MAX) {
    throw new Error('search is too long');
  }
  return {
    status: status as CatalogImportStatus,
    page,
    search: search || null,
  };
}

/** Minúsculas e sem acento: o repositório compara com o texto dobrado do mesmo jeito. */
export function foldForSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function validateCatalogReview(input: {
  actorRole: AccountRole;
  actorId: string;
  submittedBy: string;
  decision: unknown;
  notes: unknown;
}): { decision: CatalogReviewDecision; notes: string } {
  if (input.actorRole !== 'REVIEWER' && input.actorRole !== 'ADMIN') {
    throw new Error('reviewer or admin role is required');
  }
  if (input.actorRole !== 'ADMIN' && input.actorId === input.submittedBy) {
    throw new Error('reviewer cannot decide their own catalog import');
  }
  if (input.decision !== 'APPROVED' && input.decision !== 'REJECTED') {
    throw new Error('decision must be APPROVED or REJECTED');
  }
  return {
    decision: input.decision,
    notes: text(input.notes, 'review notes', 2_000),
  };
}

export function validateCatalogImport(value: unknown): CatalogImportProposal {
  if (!record(value)) throw new Error('catalog import must be an object');
  if (!CATALOG_PROVENANCES.includes(value.provenance as CatalogProvenance)) {
    throw new Error('catalog scope requires research provenance');
  }
  const researcher = text(value.researcher, 'researcher', 120);
  if (!record(value.source)) throw new Error('source is required');
  const url = normalizedUrl(value.source.url);
  const title = text(value.source.title, 'source title', 300);
  if (
    !CONTENT_AUTHORITIES.includes(value.source.authority as ContentAuthority)
  ) {
    throw new Error('invalid source authority');
  }
  if (
    value.provenance === 'AI_RESEARCH' &&
    value.source.authority === 'OFFICIAL'
  ) {
    // A IA não declara fonte oficial (AGENTS §5): só um humano marca OFFICIAL.
    throw new Error('AI research cannot declare an OFFICIAL source');
  }
  if (!record(value.program)) throw new Error('program is required');
  const goal = text(value.program.goal, 'program goal', 40) as StudyGoalId;
  if (!STUDY_GOALS.includes(goal)) throw new Error('invalid program goal');
  const level = optionalEnum(value.program.level, ['tecnico', 'superior']);
  const area = optionalEnum(value.program.area, [
    'exatas',
    'biologicas',
    'humanas',
    'tecnico',
  ]) as CourseArea | undefined;
  if (value.program.isDefault !== true && value.program.isDefault !== false) {
    throw new Error('program isDefault must be boolean');
  }
  if (goal === 'tecnico' && level !== 'tecnico') {
    throw new Error('technical programs require tecnico level');
  }
  if (goal === 'faculdade-pos' && level !== 'superior') {
    throw new Error('higher education programs require superior level');
  }
  if (!['tecnico', 'faculdade-pos'].includes(goal) && level !== undefined) {
    throw new Error('level is only valid for course programs');
  }
  const examBlueprintId = optionalUuid(
    value.program.examBlueprintId,
    'exam blueprint id',
  );
  const examBlueprint = optionalExamBlueprint(value.program.examBlueprint);
  const isExam = ['enem', 'vestibular'].includes(goal);
  if (examBlueprintId && examBlueprint) {
    throw new Error('use either an existing or a new Exam Blueprint');
  }
  if (isExam && !examBlueprintId && !examBlueprint) {
    throw new Error('exam programs require an Exam Blueprint');
  }
  if (!isExam && (examBlueprintId || examBlueprint)) {
    throw new Error('Exam Blueprint is only valid for exam programs');
  }
  if (examBlueprint && value.source.authority !== 'OFFICIAL') {
    throw new Error('a new Exam Blueprint requires an OFFICIAL source');
  }
  const coverage =
    value.program.coverage === undefined
      ? 'COMPLETE'
      : optionalEnum(value.program.coverage, PROGRAM_COVERAGES);
  if (isExam && coverage === 'PARTIAL') {
    // Escopo de prova vem do Blueprint vigente: não existe "parte" dele publicada.
    throw new Error('exam programs cannot be partial');
  }
  if (
    !Array.isArray(value.subjects) ||
    value.subjects.length === 0 ||
    value.subjects.length > 100
  ) {
    throw new Error('subjects must contain between 1 and 100 items');
  }
  const subjectCodes = new Set<string>();
  const subjects = value.subjects.map((rawSubject) => {
    if (!record(rawSubject)) throw new Error('invalid subject');
    const code = catalogCode(rawSubject.code, 'subject code');
    if (subjectCodes.has(code)) throw new Error('duplicate subject code');
    subjectCodes.add(code);
    if (!Array.isArray(rawSubject.topics) || rawSubject.topics.length > 500) {
      throw new Error('topics must be a list with at most 500 items');
    }
    const topicCodes = new Set<string>();
    return {
      code,
      name: text(rawSubject.name, 'subject name', 200),
      topics: rawSubject.topics.map((rawTopic) => {
        if (!record(rawTopic)) throw new Error('invalid topic');
        const topicCode = catalogCode(rawTopic.code, 'topic code');
        if (topicCodes.has(topicCode)) throw new Error('duplicate topic code');
        topicCodes.add(topicCode);
        const rawConcepts = rawTopic.concepts ?? [];
        if (!Array.isArray(rawConcepts) || rawConcepts.length > 500) {
          throw new Error('concepts must be a list with at most 500 items');
        }
        if (rawTopic.possible !== undefined && rawTopic.possible !== true) {
          throw new Error('topic possible must be true when present');
        }
        if (rawTopic.possible && isExam) {
          throw new Error('exam programs cannot have possible topics');
        }
        const conceptCodes = new Set<string>();
        return {
          code: topicCode,
          name: text(rawTopic.name, 'topic name', 200),
          ...(rawTopic.possible ? { possible: true as const } : {}),
          concepts: rawConcepts.map((rawConcept) => {
            if (!record(rawConcept)) throw new Error('invalid concept');
            const conceptCode = catalogCode(rawConcept.code, 'concept code');
            if (conceptCodes.has(conceptCode)) {
              throw new Error('duplicate concept code');
            }
            conceptCodes.add(conceptCode);
            return {
              code: conceptCode,
              name: text(rawConcept.name, 'concept name', 200),
              ...(rawConcept.description === undefined
                ? {}
                : {
                    description: text(
                      rawConcept.description,
                      'concept description',
                      2_000,
                    ),
                  }),
            };
          }),
        };
      }),
    };
  });
  return {
    researcher,
    provenance: value.provenance as CatalogProvenance,
    source: {
      url,
      title,
      authority: value.source.authority as ContentAuthority,
    },
    program: {
      code: catalogCode(value.program.code, 'program code'),
      name: text(value.program.name, 'program name', 200),
      goal,
      ...(level ? { level } : {}),
      ...(value.program.group === undefined
        ? {}
        : { group: text(value.program.group, 'program group', 100) }),
      ...(area ? { area } : {}),
      ...(examBlueprintId ? { examBlueprintId } : {}),
      ...(examBlueprint ? { examBlueprint } : {}),
      isDefault: value.program.isDefault,
      coverage,
    },
    subjects,
  };
}

const STUDY_GOALS: readonly StudyGoalId[] = [
  'enem',
  'vestibular',
  'concurso',
  'faculdade-pos',
  'tecnico',
  'reforco',
  'livre',
];

function optionalEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
): T | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new Error('invalid program classification');
  }
  return value as T;
}

function optionalExamBlueprint(
  value: unknown,
): ExamBlueprintProposal | undefined {
  if (value === undefined) return undefined;
  if (!record(value)) throw new Error('exam blueprint is invalid');
  const edition = value.edition;
  if (
    typeof edition !== 'number' ||
    !Number.isInteger(edition) ||
    edition < 1900 ||
    edition > 2200
  ) {
    throw new Error('exam blueprint edition is invalid');
  }
  const validFrom = isoDate(value.validFrom, 'exam blueprint validFrom');
  const validUntil =
    value.validUntil === undefined
      ? undefined
      : isoDate(value.validUntil, 'exam blueprint validUntil');
  if (validUntil && validUntil < validFrom) {
    throw new Error('exam blueprint validity is inverted');
  }
  return {
    examCode: catalogCode(value.examCode, 'exam code'),
    examName: text(value.examName, 'exam name', 200),
    edition,
    validFrom,
    ...(validUntil ? { validUntil } : {}),
  };
}

function isoDate(value: unknown, field: string): string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ||
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value
  ) {
    throw new Error(`${field} is invalid`);
  }
  return value;
}

function optionalUuid(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new Error(`${field} is invalid`);
  }
  return value;
}

function normalizedUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2_000) {
    throw new Error('source URL is required');
  }
  const parsed = new URL(value);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('source URL must use http or https');
  }
  return parsed.toString();
}

function catalogCode(value: unknown, field: string): string {
  const code = text(value, field, 100).toUpperCase();
  if (!/^[A-Z0-9_]+$/.test(code)) throw new Error(`${field} is invalid`);
  return code;
}

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error(`${field} is required`);
  }
  return value.trim();
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
