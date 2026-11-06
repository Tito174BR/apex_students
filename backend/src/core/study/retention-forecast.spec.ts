import { forecastRetention } from './retention-forecast.js';

describe('forecastRetention', () => {
  it('projects less loss when the student reviews or practices', () => {
    const result = forecastRetention({
      mastery: 0.6,
      retention: 0.7,
      daysUntilGoal: 30,
    });
    const finals = result.projections.map(
      (projection) => projection.points.at(-1)?.retention ?? 0,
    );

    expect(finals[1]).toBeGreaterThan(finals[0]);
    expect(finals[2]).toBeGreaterThan(finals[1]);
    expect(result.policy).toBe('KAIRYA_RETENTION_V1');
  });

  it('rejects an unsupported forecast horizon', () => {
    expect(() =>
      forecastRetention({ mastery: 0.6, retention: 0.7, daysUntilGoal: 91 }),
    ).toThrow('daysUntilGoal must be an integer between 1 and 90');
  });
});
