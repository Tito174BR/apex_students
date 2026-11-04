export type SessionStatus =
  'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ABANDONED' | 'ARCHIVED';

const transitions: Record<SessionStatus, readonly SessionStatus[]> = {
  ACTIVE: ['PAUSED', 'COMPLETED', 'ABANDONED'],
  PAUSED: ['ACTIVE', 'ABANDONED'],
  COMPLETED: ['ARCHIVED'],
  ABANDONED: ['ARCHIVED'],
  ARCHIVED: [],
};

export interface SessionTransition {
  from: SessionStatus;
  to: SessionStatus;
  allowed: boolean;
}

export function validateSessionTransition(
  from: SessionStatus,
  to: SessionStatus,
): SessionTransition {
  return { from, to, allowed: transitions[from].includes(to) };
}

export function isSessionStatus(value: unknown): value is SessionStatus {
  return typeof value === 'string' && value in transitions;
}
