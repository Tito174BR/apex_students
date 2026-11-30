import type { CourseArea, StudyGoalId } from '../study/starter-topics.js';

export interface PublishedCatalogTopic {
  id: string;
  code: string;
  name: string;
  order: number;
  /** BR-CONTENT-012: aposta do programa (ex.: atualidades), não conteúdo confirmado. */
  possible?: true;
}

export interface PublishedCatalogSubject {
  id: string;
  code: string;
  name: string;
  order: number;
  topics: PublishedCatalogTopic[];
}

export interface PublishedProgram {
  id: string;
  code: string;
  name: string;
  goal: StudyGoalId;
  level: 'tecnico' | 'superior' | null;
  group: string | null;
  area: CourseArea | null;
  isDefault: boolean;
  /** BR-CONTENT-011: o programa ainda não cobre todo o conteúdo do concurso. */
  partial?: true;
  subjects: PublishedCatalogSubject[];
}

export interface OnboardingCatalogRepository {
  loadPublishedCatalog(): Promise<PublishedProgram[]>;
}

export const ONBOARDING_CATALOG_REPOSITORY = Symbol(
  'ONBOARDING_CATALOG_REPOSITORY',
);
