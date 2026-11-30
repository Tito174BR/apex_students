import { describe, expect, it } from 'vitest';
import {
  AI_MODEL_CATALOG,
  AiModelNotAllowedError,
  billedTokens,
  deprioritizeCoolingDown,
  estimatedCostUsd,
  modelCandidates,
  selectableModels,
} from './model-catalog.js';

const all = null;
const provider = (id: string) =>
  AI_MODEL_CATALOG.find((m) => m.id === id)?.provider;

describe('model catalog', () => {
  it('keeps model ids unique across providers (cobrança e provedor derivam do id)', () => {
    const ids = AI_MODEL_CATALOG.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('limits each plan to its models and hides what the providers lack', () => {
    expect(selectableModels('free', all).map((m) => m.id)).toEqual([
      'openai/gpt-oss-20b',
      'deepseek-flash',
    ]);
    expect(
      selectableModels('apex', new Set(['deepseek-v4-pro'])).map((m) => m.id),
    ).toEqual(['deepseek-v4-pro']);
  });

  it('automatic starts cheapest for short questions and strongest for long ones, across providers', () => {
    const short = modelCandidates({
      plan: 'pro',
      available: all,
      message: 'oi',
    });
    expect(short[0]).toBe('openai/gpt-oss-20b');
    expect(short).toContain('deepseek-flash');
    expect(
      modelCandidates({
        plan: 'apex',
        available: all,
        message: 'x'.repeat(2_000),
      })[0],
    ).toMatch(/qwen|deepseek-v4-pro/);
  });

  it('puts the chosen model first and keeps fallbacks inside the plan', () => {
    const ids = modelCandidates({
      plan: 'pro',
      requested: 'openai/gpt-oss-120b',
      available: all,
      message: 'oi',
    });
    expect(ids[0]).toBe('openai/gpt-oss-120b');
    expect(ids).not.toContain('deepseek-v4-pro');
  });

  it('rejects a model outside the plan instead of silently downgrading', () => {
    expect(() =>
      modelCandidates({
        plan: 'free',
        requested: 'deepseek-v4-pro',
        available: all,
        message: 'oi',
      }),
    ).toThrow(AiModelNotAllowedError);
  });

  it('still tries the plan models when the provider list is empty', () => {
    expect(
      modelCandidates({ plan: 'free', available: new Set(), message: 'oi' }),
    ).toHaveLength(2);
  });

  it('round-robin alternates the first provider on each request', () => {
    const first = (turn: number) =>
      provider(
        modelCandidates({
          plan: 'free',
          available: all,
          message: 'oi',
          strategy: 'round-robin',
          turn,
        })[0],
      );
    expect([first(0), first(1), first(2)]).toEqual([
      'groq',
      'deepseek',
      'groq',
    ]);
  });

  it('fallback strategy keeps the primary provider first', () => {
    const ids = modelCandidates({
      plan: 'free',
      available: all,
      message: 'oi',
      strategy: 'fallback',
      primary: 'deepseek',
    });
    expect(ids.map(provider)).toEqual(['deepseek', 'groq']);
  });

  it('manual never switches model on its own', () => {
    expect(
      modelCandidates({
        plan: 'free',
        available: all,
        message: 'oi',
        strategy: 'manual',
        defaultModel: 'deepseek-flash',
      }),
    ).toEqual(['deepseek-flash']);
    expect(
      modelCandidates({
        plan: 'pro',
        requested: 'openai/gpt-oss-120b',
        available: all,
        message: 'oi',
        strategy: 'manual',
      }),
    ).toEqual(['openai/gpt-oss-120b']);
  });

  it('moves providers in cooldown to the end without dropping them', () => {
    expect(
      deprioritizeCoolingDown(
        ['openai/gpt-oss-20b', 'deepseek-flash'],
        new Set(['groq']),
      ),
    ).toEqual(['deepseek-flash', 'openai/gpt-oss-20b']);
  });

  it('bills tokens by the multiplier of the model that answered', () => {
    expect(billedTokens('openai/gpt-oss-120b', 1_001)).toBe(1_502);
    expect(billedTokens('deepseek-v4-pro', 3)).toBe(9);
    expect(billedTokens('modelo-interno', 10)).toBe(10);
  });

  it('estimates financial cost separately from credits', () => {
    expect(estimatedCostUsd('openai/gpt-oss-20b', 1_000_000, 1_000_000)).toBe(
      0.375,
    );
    expect(estimatedCostUsd('modelo-interno', 10, 10)).toBeNull();
  });
});
