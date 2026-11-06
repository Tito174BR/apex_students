export type RetentionScenario = 'NO_ACTION' | 'QUICK_REVIEW' | 'PRACTICE';

export interface RetentionForecastInput {
  mastery: number;
  retention: number;
  daysUntilGoal: number;
}

export interface RetentionPoint {
  day: number;
  retention: number;
}

export interface RetentionProjection {
  scenario: RetentionScenario;
  points: RetentionPoint[];
}

export interface RetentionForecast {
  projections: RetentionProjection[];
  recommendedScenario: RetentionScenario;
  policy: 'KAIRYA_RETENTION_V1';
}

export function forecastRetention(
  input: RetentionForecastInput,
): RetentionForecast {
  assertProbability(input.mastery, 'mastery');
  assertProbability(input.retention, 'retention');
  if (
    !Number.isInteger(input.daysUntilGoal) ||
    input.daysUntilGoal < 1 ||
    input.daysUntilGoal > 90
  ) {
    throw new Error('daysUntilGoal must be an integer between 1 and 90');
  }

  const stabilityDays = 14 + input.mastery * 28;
  const days = [
    ...new Set(
      [0, 0.25, 0.5, 0.75, 1].map((step) =>
        Math.round(input.daysUntilGoal * step),
      ),
    ),
  ];
  const projections: RetentionProjection[] = [
    projection('NO_ACTION', input.retention, stabilityDays, days),
    projection(
      'QUICK_REVIEW',
      Math.max(input.retention, 0.78),
      stabilityDays * 1.25,
      days,
    ),
    projection(
      'PRACTICE',
      Math.max(input.retention, 0.9),
      stabilityDays * 1.6,
      days,
    ),
  ];
  const finalRetention = (scenario: RetentionScenario) =>
    projections
      .find((projection) => projection.scenario === scenario)
      ?.points.at(-1)?.retention ?? 0;
  const recommendedScenario =
    finalRetention('NO_ACTION') >= 0.6
      ? 'NO_ACTION'
      : finalRetention('QUICK_REVIEW') >= 0.6
        ? 'QUICK_REVIEW'
        : 'PRACTICE';

  return { projections, recommendedScenario, policy: 'KAIRYA_RETENTION_V1' };
}

function projection(
  scenario: RetentionScenario,
  initialRetention: number,
  stabilityDays: number,
  days: number[],
): RetentionProjection {
  return {
    scenario,
    points: days.map((day) => ({
      day,
      retention: Number(
        (initialRetention * Math.exp(-day / stabilityDays)).toFixed(3),
      ),
    })),
  };
}

function assertProbability(value: number, field: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`${field} must be a number between 0 and 1`);
  }
}
