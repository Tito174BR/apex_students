// Progresso de um estudante em um assunto, atualizado a cada sessão
// concluída. Regra pura e determinística: recebe o progresso anterior (ou
// null na primeira vez) e o resultado da sessão, devolve o novo progresso —
// quem persiste é o chamador.

export type TopicStatus = 'NOT_STARTED' | 'LEARNING' | 'REVIEWING' | 'MASTERED';

/** 1 = perdido · 2 = inseguro · 3 = seguro · 4 = dominei */
export type Confidence = 1 | 2 | 3 | 4;

export interface TopicProgress {
  topicId: string;
  status: TopicStatus;
  /** Estimativa de domínio entre 0 e 1. */
  mastery: number;
  sessions: number;
  /** Etapa da revisão espaçada (R1..R4); 0 = nunca estudado. */
  reviewStage: number;
  lastStudiedAt: string | null;
  nextReviewAt: string | null;
}

export interface SessionOutcome {
  topicId: string;
  completedAt: string;
  correct: number;
  total: number;
  /** Dentre os acertos, quantos foram declarados como chute. */
  guessed?: number;
  confidence: Confidence;
}

/** Dias até a próxima revisão em cada etapa (R1 = dia seguinte). */
export const REVIEW_INTERVAL_DAYS: Readonly<Record<number, number>> = {
  1: 1,
  2: 3,
  3: 7,
  4: 21,
};
export const MAX_REVIEW_STAGE = 4;
/** Abaixo disso a sessão conta como "não fixou" e a revisão recomeça. */
export const PASSING_SCORE = 0.6;

const CONFIDENCE_WEIGHT: Record<Confidence, number> = {
  1: 0.2,
  2: 0.45,
  3: 0.7,
  4: 0.9,
};

export function emptyProgress(topicId: string): TopicProgress {
  return {
    topicId,
    status: 'NOT_STARTED',
    mastery: 0,
    sessions: 0,
    reviewStage: 0,
    lastStudiedAt: null,
    nextReviewAt: null,
  };
}

export function applySessionOutcome(
  previous: TopicProgress | null,
  outcome: SessionOutcome,
): TopicProgress {
  assertOutcome(outcome);
  const base = previous ?? emptyProgress(outcome.topicId);
  if (base.topicId !== outcome.topicId) {
    throw new Error('outcome topicId does not match progress topicId');
  }

  const confidence = CONFIDENCE_WEIGHT[outcome.confidence];
  const demonstratedCorrect = outcome.correct - (outcome.guessed ?? 0);
  const score = outcome.total > 0 ? demonstratedCorrect / outcome.total : null;
  // Sem questões, só a autoavaliação conta — e com teto, porque confiança
  // sem evidência não prova domínio.
  const performance =
    score === null ? confidence * 0.8 : 0.7 * score + 0.3 * confidence;

  // Uma sessão sozinha não é domínio: a primeira vale 85% do desempenho e as
  // seguintes fazem média com o que já existia.
  const mastery = round(
    base.sessions === 0
      ? performance * 0.85
      : 0.6 * base.mastery + 0.4 * performance,
  );

  const failed = score !== null && score < PASSING_SCORE;
  const reviewStage = failed
    ? 1
    : Math.min(base.reviewStage + 1, MAX_REVIEW_STAGE);
  const sessions = base.sessions + 1;

  return {
    topicId: base.topicId,
    status: statusFor(mastery, reviewStage, sessions),
    mastery,
    sessions,
    reviewStage,
    lastStudiedAt: outcome.completedAt,
    nextReviewAt: addDays(
      outcome.completedAt,
      REVIEW_INTERVAL_DAYS[reviewStage]!,
    ),
  };
}

/** Revisão vencida: a data marcada já passou. */
export function isReviewDue(progress: TopicProgress, now: string): boolean {
  return (
    progress.nextReviewAt !== null &&
    Date.parse(progress.nextReviewAt) <= Date.parse(now)
  );
}

function statusFor(
  mastery: number,
  reviewStage: number,
  sessions: number,
): TopicStatus {
  if (mastery >= 0.85 && reviewStage >= 3) return 'MASTERED';
  if (sessions === 1 || mastery < 0.5) return 'LEARNING';
  return 'REVIEWING';
}

function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * 86_400_000).toISOString();
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export function isConfidence(value: unknown): value is Confidence {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

function assertOutcome(outcome: SessionOutcome): void {
  if (!outcome.topicId) throw new Error('topicId is required');
  if (Number.isNaN(Date.parse(outcome.completedAt))) {
    throw new Error('completedAt must be an ISO date');
  }
  if (!Number.isInteger(outcome.total) || outcome.total < 0) {
    throw new Error('total must be a non-negative integer');
  }
  if (
    !Number.isInteger(outcome.correct) ||
    outcome.correct < 0 ||
    outcome.correct > outcome.total
  ) {
    throw new Error('correct must be an integer between 0 and total');
  }
  if (
    outcome.guessed !== undefined &&
    (!Number.isInteger(outcome.guessed) ||
      outcome.guessed < 0 ||
      outcome.guessed > outcome.correct)
  ) {
    throw new Error('guessed must be an integer between 0 and correct');
  }
  if (!isConfidence(outcome.confidence)) {
    throw new Error('confidence must be 1, 2, 3 or 4');
  }
}
