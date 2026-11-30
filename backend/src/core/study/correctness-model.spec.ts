import { describe, expect, it } from 'vitest';
import {
  BASELINE_MODEL_VERSION,
  CORRECTNESS_FEATURES,
  MIN_HOLDOUT_QUESTIONS,
  correctnessFeatures,
  evaluateCorrectness,
  predictCorrectness,
  trainAndEvaluate,
  trainCorrectnessModel,
  type CorrectnessSample,
} from './correctness-model.js';

const AT = '2026-11-08T12:00:00.000Z';

function before(mastery: number, sessions = 3) {
  return {
    mastery,
    sessions,
    reviewStage: 2,
    lastStudiedAt: '2026-11-05T12:00:00.000Z',
    nextReviewAt: '2026-11-08T12:00:00.000Z',
  };
}

// Builder de teste: acerto real = 0.2 + 0.7 × domínio, sorteio com semente fixa.
function synthetic(count: number): CorrectnessSample[] {
  let seed = 42;
  const random = () =>
    (seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31;
  return Array.from({ length: count }, (_, i) => {
    const mastery = Math.round(random() * 100) / 100;
    const total = 10;
    let correct = 0;
    for (let q = 0; q < total; q += 1)
      if (random() < 0.2 + 0.7 * mastery) correct += 1;
    return {
      before: before(mastery),
      at: new Date(Date.parse(AT) + i * 60_000).toISOString(),
      correct,
      total,
    };
  });
}

describe('correctness model (BR-STUDY-013)', () => {
  it('monta as features em [0, 1] e trata quem nunca estudou', () => {
    expect(correctnessFeatures(null, AT)).toEqual([0, 0, 0, 1, 0]);
    expect(correctnessFeatures(before(0.8), AT)).toEqual([
      0.8, 0.5, 0.3, 0.05, 0,
    ]);
    const overdue = {
      ...before(0.8),
      nextReviewAt: '2026-10-09T12:00:00.000Z',
    };
    expect(correctnessFeatures(overdue, AT)[4]).toBe(1);
    expect(() => correctnessFeatures(null, 'ontem')).toThrow();
  });

  it('sem modelo ativo usa o domínio como linha de base', () => {
    expect(predictCorrectness(null, null, AT)).toEqual({
      probability: 0.5,
      modelVersion: BASELINE_MODEL_VERSION,
    });
    expect(predictCorrectness(null, before(0.7), AT).probability).toBe(0.7);
  });

  it('treina de forma determinística e aprende a relação real', () => {
    const samples = synthetic(400);
    const a = trainCorrectnessModel(samples, 'v1');
    expect(trainCorrectnessModel(samples, 'v1')).toEqual(a);
    const low = predictCorrectness(a, before(0), AT).probability;
    const high = predictCorrectness(a, before(1), AT).probability;
    expect(low).toBeGreaterThan(0.1);
    expect(low).toBeLessThan(0.35);
    expect(high).toBeGreaterThan(0.8);
    expect(evaluateCorrectness(a, samples).logLoss).toBeLessThan(
      evaluateCorrectness(null, samples).logLoss,
    );
  });

  it('só marca elegível com holdout suficiente e melhor que a linha de base', () => {
    const big = trainAndEvaluate(synthetic(400), 'v2');
    expect(big.holdout.questions).toBeGreaterThanOrEqual(MIN_HOLDOUT_QUESTIONS);
    expect(big.eligible).toBe(true);

    const small = trainAndEvaluate(synthetic(40), 'v3');
    expect(small.eligible).toBe(false);
    expect(small.reason).toMatch(/mínimo/);
  });

  it('recusa versão, features e amostras inválidas', () => {
    const model = trainCorrectnessModel(synthetic(20), 'v4');
    expect(() =>
      predictCorrectness({ ...model, version: 'V 1' }, null, AT),
    ).toThrow();
    expect(() =>
      predictCorrectness({ ...model, features: ['mastery'] }, null, AT),
    ).toThrow(/features/);
    expect(() =>
      predictCorrectness({ ...model, bias: Number.NaN }, null, AT),
    ).toThrow(/weights/);
    expect(() =>
      trainCorrectnessModel(
        [{ before: null, at: AT, correct: 3, total: 2 }],
        'v5',
      ),
    ).toThrow();
    expect(() => trainCorrectnessModel([], 'v6')).toThrow();
    expect(model.features).toEqual([...CORRECTNESS_FEATURES]);
  });
});
