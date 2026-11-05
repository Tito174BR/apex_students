import { decideNextActivity, type StudySignals } from './study-decision.js';

const healthySignals: StudySignals = {
  mastery: 0.8,
  retention: 0.8,
  prerequisiteMastery: 0.8,
  misconceptionCount: 0,
  reviewDue: false,
};

describe('decideNextActivity', () => {
  it('blocks progress when a critical prerequisite is weak', () => {
    expect(
      decideNextActivity({ ...healthySignals, prerequisiteMastery: 0.3 })
        .activity,
    ).toBe('PREREQUISITE_REVIEW');
  });

  it('reviews even with high mastery when retention is low', () => {
    expect(
      decideNextActivity({ ...healthySignals, retention: 0.4 }).activity,
    ).toBe('REVIEW');
  });

  it('remediates recurring misconceptions before advancing', () => {
    expect(
      decideNextActivity({ ...healthySignals, misconceptionCount: 2 }).activity,
    ).toBe('REMEDIATE');
  });
});
