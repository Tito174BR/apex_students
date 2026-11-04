import { validateSessionTransition } from './session-state.js';

describe('validateSessionTransition', () => {
  it('allows a paused session to resume', () => {
    expect(validateSessionTransition('PAUSED', 'ACTIVE').allowed).toBe(true);
  });

  it('does not reopen an archived session', () => {
    expect(validateSessionTransition('ARCHIVED', 'ACTIVE').allowed).toBe(false);
  });
});
