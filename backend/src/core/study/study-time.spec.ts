import { describe, expect, it } from 'vitest';
import {
  STUDY_RECHARGE_MS,
  applyHeartbeat,
  studyTimeStatus,
} from './study-time.js';

const at = (iso: string) => new Date(iso);

describe('tempo de estudo (BR-STUDY-011)', () => {
  it('limite por plano: 1h30, 4h e 6h; ADMIN sem limite', () => {
    const now = at('2026-11-12T12:00:00Z');
    expect(studyTimeStatus('free', 'STUDENT', null, now).limitSeconds).toBe(
      5400,
    );
    expect(studyTimeStatus('pro', 'STUDENT', null, now).limitSeconds).toBe(
      14400,
    );
    expect(studyTimeStatus('apex', 'STUDENT', null, now).limitSeconds).toBe(
      21600,
    );
    expect(
      studyTimeStatus(
        'free',
        'ADMIN',
        { usedSeconds: 99999, lastActivityAt: now.toISOString() },
        now,
      ),
    ).toMatchObject({
      limitSeconds: null,
      remainingSeconds: null,
      blocked: false,
    });
  });

  it('bloqueia ao atingir o limite e recarrega após 3 horas sem estudar', () => {
    const last = '2026-11-12T12:00:00Z';
    const state = { usedSeconds: 5400, lastActivityAt: last };
    expect(
      studyTimeStatus('free', 'STUDENT', state, at('2026-11-12T13:00:00Z')),
    ).toMatchObject({
      blocked: true,
      remainingSeconds: 0,
      rechargeAt: new Date(Date.parse(last) + STUDY_RECHARGE_MS).toISOString(),
    });
    expect(
      studyTimeStatus('free', 'STUDENT', state, at('2026-11-12T15:00:00Z')),
    ).toMatchObject({
      blocked: false,
      usedSeconds: 0,
    });
  });

  it('pulso conta no máximo 60 s e nunca mais que o relógio', () => {
    const first = applyHeartbeat(null, 30, at('2026-11-12T12:00:00Z'));
    expect(first.usedSeconds).toBe(30);
    expect(
      applyHeartbeat(first, 9999, at('2026-11-12T12:00:10Z')).usedSeconds,
    ).toBe(45);
    expect(
      applyHeartbeat(first, 9999, at('2026-11-12T12:05:00Z')).usedSeconds,
    ).toBe(90);
    expect(
      applyHeartbeat(first, -5, at('2026-11-12T12:01:00Z')).usedSeconds,
    ).toBe(30);
    // Depois de 3 horas parado, recomeça do zero.
    expect(
      applyHeartbeat(
        { usedSeconds: 5000, lastActivityAt: '2026-11-12T08:00:00Z' },
        30,
        at('2026-11-12T12:00:00Z'),
      ).usedSeconds,
    ).toBe(30);
  });
});
