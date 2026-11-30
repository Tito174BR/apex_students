// Probabilidade de acerto da próxima sessão num assunto (BR-STUDY-013).
// Regressão logística binomial sobre o progresso anterior à sessão. Regra
// pura e determinística: mesmo histórico → mesmos pesos. Treinar só produz
// candidato; quem ativa um modelo é uma pessoa (ADMIN), nunca o código.

import type { TopicProgress } from './topic-progress.js';

export const CORRECTNESS_MODEL_KIND = 'topic-correctness';
export const CORRECTNESS_FEATURES = [
  'mastery',
  'review_stage',
  'sessions',
  'days_since_last',
  'days_overdue',
] as const;
/** Sem modelo ativo, a previsão é o próprio domínio (com teto) — modelVersion abaixo. */
export const BASELINE_MODEL_VERSION = 'baseline-mastery';
/** Mínimo de questões no holdout para um candidato poder ser promovido. */
export const MIN_HOLDOUT_QUESTIONS = 500;
export const HOLDOUT_FRACTION = 0.2;

/** Poucas sessões com questões para separar treino e holdout: o admin precisa saber quantas faltam. */
export class NotEnoughTrainingDataError extends Error {
  constructor(
    readonly sessions: number,
    readonly needed: number,
  ) {
    super(
      `training needs ${needed} sessions with questions, found ${sessions}`,
    );
  }
}

const DAY_MS = 86_400_000;
const P_MIN = 0.02;
const P_MAX = 0.98;

export type ProgressSnapshot = Pick<
  TopicProgress,
  'mastery' | 'sessions' | 'reviewStage' | 'lastStudiedAt' | 'nextReviewAt'
>;

export interface LogisticModel {
  version: string;
  features: readonly string[];
  bias: number;
  weights: readonly number[];
}

/** Uma sessão com questões: estado antes dela e o que aconteceu. */
export interface CorrectnessSample {
  before: ProgressSnapshot | null;
  at: string;
  /** Acertos demonstrados (sem chute). */
  correct: number;
  total: number;
}

export interface CorrectnessMetrics {
  sessions: number;
  questions: number;
  logLoss: number;
  brier: number;
}

export interface TrainingReport {
  model: LogisticModel;
  trainedOn: CorrectnessMetrics;
  holdout: CorrectnessMetrics;
  baselineHoldout: CorrectnessMetrics;
  /** Pode ir para revisão humana de promoção; não promove nada sozinho. */
  eligible: boolean;
  reason: string;
}

/** Vetor na ordem de CORRECTNESS_FEATURES, cada valor em [0, 1]. */
export function correctnessFeatures(
  before: ProgressSnapshot | null,
  at: string,
): number[] {
  const now = Date.parse(at);
  if (Number.isNaN(now)) throw new Error('at must be an ISO date');
  if (!before || before.sessions === 0) return [0, 0, 0, 1, 0];
  const days = (iso: string | null) =>
    iso === null ? null : (now - Date.parse(iso)) / DAY_MS;
  const since = days(before.lastStudiedAt);
  const overdue = days(before.nextReviewAt);
  return [
    clamp(before.mastery, 0, 1),
    clamp(before.reviewStage / 4, 0, 1),
    Math.min(before.sessions, 10) / 10,
    since === null ? 1 : clamp(since / 60, 0, 1),
    overdue === null ? 0 : clamp(overdue / 30, 0, 1),
  ];
}

export function predictCorrectness(
  model: LogisticModel | null,
  before: ProgressSnapshot | null,
  at: string,
): { probability: number; modelVersion: string } {
  if (model) assertModel(model);
  return {
    probability: round(rawProbability(model, before, at)),
    modelVersion: model?.version ?? BASELINE_MODEL_VERSION,
  };
}

function rawProbability(
  model: LogisticModel | null,
  before: ProgressSnapshot | null,
  at: string,
): number {
  const x = correctnessFeatures(before, at);
  // Linha de base: o domínio já estimado; sem histórico, 50%.
  if (!model) return x[2] === 0 ? 0.5 : clamp(x[0]!, P_MIN, P_MAX);
  return sigmoid(dot(model.weights, x) + model.bias);
}

/**
 * Descida de gradiente em lote, pesos começando em zero, L2 só nos pesos.
 * Cada sessão pesa pelo número de questões (verossimilhança binomial).
 */
export function trainCorrectnessModel(
  samples: readonly CorrectnessSample[],
  version: string,
  options: { epochs?: number; learningRate?: number; l2?: number } = {},
): LogisticModel {
  const { epochs = 2_000, learningRate = 1, l2 = 0.001 } = options;
  const data = prepared(samples);
  const questions = data.reduce((sum, s) => sum + s.total, 0);
  if (questions === 0) throw new Error('training needs at least one question');
  const weights = CORRECTNESS_FEATURES.map(() => 0);
  let bias = 0;
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const grad = weights.map(() => 0);
    let gradBias = 0;
    for (const s of data) {
      const error = s.total * sigmoid(dot(weights, s.x) + bias) - s.correct;
      gradBias += error;
      s.x.forEach((value, i) => (grad[i]! += error * value));
    }
    bias -= (learningRate * gradBias) / questions;
    weights.forEach((w, i) => {
      weights[i] = w - learningRate * (grad[i]! / questions + l2 * w);
    });
  }
  const model = {
    version,
    features: [...CORRECTNESS_FEATURES],
    bias,
    weights,
  };
  assertModel(model);
  return model;
}

/** model = null avalia a linha de base. */
export function evaluateCorrectness(
  model: LogisticModel | null,
  samples: readonly CorrectnessSample[],
): CorrectnessMetrics {
  if (model) assertModel(model);
  let questions = 0;
  let logLoss = 0;
  let brier = 0;
  let sessions = 0;
  for (const s of samples) {
    if (s.total === 0) continue;
    assertSample(s);
    sessions += 1;
    const p = clamp(rawProbability(model, s.before, s.at), P_MIN, P_MAX);
    const wrong = s.total - s.correct;
    questions += s.total;
    logLoss -= s.correct * Math.log(p) + wrong * Math.log(1 - p);
    brier += s.correct * (1 - p) ** 2 + wrong * p ** 2;
  }
  return {
    sessions,
    questions,
    logLoss: questions ? round6(logLoss / questions) : 0,
    brier: questions ? round6(brier / questions) : 0,
  };
}

/**
 * Separa os últimos 20% (por data) como holdout, treina no restante e
 * compara com a linha de base. Elegível = holdout grande o bastante e log
 * loss menor que a linha de base.
 */
export function trainAndEvaluate(
  samples: readonly CorrectnessSample[],
  version: string,
): TrainingReport {
  const usable = samples
    .filter((s) => s.total > 0)
    .map((s) => (assertSample(s), s))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const cut = Math.floor(usable.length * (1 - HOLDOUT_FRACTION));
  if (cut === 0) {
    // Menor n com floor(n * 0,8) >= 1: sem isso o treino ficaria vazio.
    throw new NotEnoughTrainingDataError(
      usable.length,
      Math.ceil(1 / (1 - HOLDOUT_FRACTION)),
    );
  }
  const train = usable.slice(0, cut);
  const holdout = usable.slice(cut);
  const model = trainCorrectnessModel(train, version);
  const trainedOn = evaluateCorrectness(model, train);
  const holdoutMetrics = evaluateCorrectness(model, holdout);
  const baselineHoldout = evaluateCorrectness(null, holdout);
  let reason = 'supera a linha de base no holdout';
  if (holdoutMetrics.questions < MIN_HOLDOUT_QUESTIONS) {
    reason = `holdout com ${holdoutMetrics.questions} questões (mínimo ${MIN_HOLDOUT_QUESTIONS})`;
  } else if (holdoutMetrics.logLoss >= baselineHoldout.logLoss) {
    reason = 'não supera a linha de base no holdout';
  }
  return {
    model,
    trainedOn,
    holdout: holdoutMetrics,
    baselineHoldout,
    eligible: reason === 'supera a linha de base no holdout',
    reason,
  };
}

export function assertModel(model: LogisticModel): void {
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(model.version)) {
    throw new Error('invalid model version');
  }
  if (
    model.features.length !== CORRECTNESS_FEATURES.length ||
    model.features.some((f, i) => f !== CORRECTNESS_FEATURES[i])
  ) {
    throw new Error('model features do not match this code');
  }
  if (
    model.weights.length !== model.features.length ||
    ![model.bias, ...model.weights].every(Number.isFinite)
  ) {
    throw new Error('model weights are invalid');
  }
}

function prepared(samples: readonly CorrectnessSample[]) {
  return samples
    .filter((s) => s.total > 0)
    .map((s) => {
      assertSample(s);
      return {
        x: correctnessFeatures(s.before, s.at),
        correct: s.correct,
        total: s.total,
      };
    });
}

function assertSample(s: CorrectnessSample): void {
  if (
    !Number.isInteger(s.total) ||
    !Number.isInteger(s.correct) ||
    s.correct < 0 ||
    s.correct > s.total
  ) {
    throw new Error('sample correct must be an integer between 0 and total');
  }
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

function dot(a: readonly number[], b: readonly number[]): number {
  return a.reduce((sum, value, i) => sum + value * b[i]!, 0);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}
