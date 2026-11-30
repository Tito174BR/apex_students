import { describe, expect, it } from 'vitest';
import {
  MAX_OBJECTIVES_BY_PLAN,
  PLAN_CATALOG,
  SUBSCRIPTION_PLANS,
  isSubscriptionPlan,
  publicPlanCatalog,
} from './plan-catalog.js';

describe('plan catalog', () => {
  it('keeps product limits in one canonical catalog', () => {
    expect(MAX_OBJECTIVES_BY_PLAN).toEqual({ free: 2, pro: 4, apex: 10 });
    expect(PLAN_CATALOG.free.limits.aiQuestionsPerDay).toBe(10);
    expect(PLAN_CATALOG.apex.limits.activeSubjects).toBeNull();
    expect(PLAN_CATALOG.pro.limits.aiQuestionsPerDay).toBeNull();
    expect(PLAN_CATALOG.apex.limits.aiQuestionsPerDay).toBeNull();
    expect(PLAN_CATALOG.free.limits.aiTokensPerMonth).toBe(100_000);
    expect(PLAN_CATALOG.pro.limits.aiTokensPerMonth).toBe(300_000);
    expect(PLAN_CATALOG.apex.limits.aiTokensPerMonth).toBe(600_000);
    expect(
      SUBSCRIPTION_PLANS.map(
        (id) => PLAN_CATALOG[id].limits.aiResponseMaxChars,
      ),
    ).toEqual([500, 1_000, 2_000]);
    expect(
      SUBSCRIPTION_PLANS.map(
        (id) => PLAN_CATALOG[id].limits.conversationHistory,
      ),
    ).toEqual([3, 10, 30]);
    expect(
      SUBSCRIPTION_PLANS.map((id) => PLAN_CATALOG[id].limits.flashcardsPerDay),
    ).toEqual([5, 10, 20]);
    expect(
      SUBSCRIPTION_PLANS.map(
        (id) => PLAN_CATALOG[id].limits.webResearchPerMonth,
      ),
    ).toEqual([2, 5, 10]);
    expect(PLAN_CATALOG.free.limits.learningAssistPerDay).toBe(5);
    expect(PLAN_CATALOG.pro.limits.learningAssistPerDay).toBeNull();
  });

  it('exposes all plans in stable upgrade order', () => {
    expect(publicPlanCatalog().map(({ id }) => id)).toEqual([
      'free',
      'pro',
      'apex',
    ]);
  });

  it('never hardcodes paid prices: they come from the payments service', () => {
    expect(PLAN_CATALOG.free.priceCents).toBe(0);
    expect(PLAN_CATALOG.pro.priceCents).toBeNull();
    expect(PLAN_CATALOG.apex.priceCents).toBeNull();
  });

  it('rejects unknown plan identifiers', () => {
    expect(isSubscriptionPlan('pro')).toBe(true);
    expect(isSubscriptionPlan('plus')).toBe(false);
  });
});
