import { describe, expect, it } from 'vitest';
import { InferenceGate } from './inference-gate.js';

describe('InferenceGate', () => {
  it('serializes work for the single inference slot', async () => {
    const gate = new InferenceGate(1, 2, 1_000);
    const order: string[] = [];
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => (release = resolve));
    const first = gate.run(async () => {
      order.push('first:start');
      await blocked;
      order.push('first:end');
    });
    const second = gate.run(async () => order.push('second'));
    await Promise.resolve();
    expect(order).toEqual(['first:start']);
    release();
    await Promise.all([first, second]);
    expect(order).toEqual(['first:start', 'first:end', 'second']);
  });

  it('rejects when the bounded queue is full', async () => {
    const gate = new InferenceGate(1, 0, 1_000);
    let release!: () => void;
    const first = gate.run(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    await expect(gate.run(async () => undefined)).rejects.toThrow('full');
    release();
    await first;
  });
});
