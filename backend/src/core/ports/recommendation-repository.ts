import type {
  RecommendationKind,
  RecommendationStatus,
} from '../content/recommendations.js';
import type { AccountRole } from './auth-repository.js';

export interface Recommendation {
  id: string;
  topicId: string;
  kind: RecommendationKind;
  url: string;
  title: string;
  status: RecommendationStatus;
  foundAt: string;
}

/** Para o painel: com o nome do assunto, para a equipe julgar se o link combina. */
export interface RecommendationForReview extends Recommendation {
  topic: string;
  discipline: string;
}

export interface RecommendationRepository {
  /** Aprovadas de um assunto, para o aluno (RLS: só APPROVED). */
  approved(
    userId: string,
    role: AccountRole,
    topicId: string,
  ): Promise<Recommendation[]>;
  /**
   * Marca o assunto como pesquisado agora e reserva `searches` no teto global de pesquisas, se a
   * última busca tiver `refreshDays` ou mais e couber no teto. `false` = não pesquisar.
   */
  claimSearch(
    topicId: string,
    searches: number,
    refreshDays: number,
  ): Promise<boolean>;
  /** Grava como PENDING; link repetido no assunto é ignorado. */
  addPending(
    topicId: string,
    items: readonly { kind: RecommendationKind; url: string; title: string }[],
  ): Promise<number>;
  forReview(
    adminId: string,
    status: RecommendationStatus,
    limit: number,
  ): Promise<RecommendationForReview[]>;
  /** Aprova ou recusa (com auditoria); `null` se não existe. */
  review(
    adminId: string,
    id: string,
    status: Exclude<RecommendationStatus, 'PENDING'>,
    reason: string,
  ): Promise<Recommendation | null>;
}

export const RECOMMENDATION_REPOSITORY = Symbol('RECOMMENDATION_REPOSITORY');
