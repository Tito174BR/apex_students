import type { DevinJobKind } from '../devin/devin-job.js';

export interface DevinSessionSnapshot {
  sessionId: string;
  url: string;
  status: string;
  statusDetail: string | null;
  acusConsumed: number;
  structuredOutput: Record<string, unknown> | null;
  pullRequests: Array<{ url: string; state: string | null }>;
}

export interface DevinAgent {
  createSession(input: {
    kind: DevinJobKind;
    title: string;
    prompt: string;
  }): Promise<DevinSessionSnapshot>;
  getSession(sessionId: string): Promise<DevinSessionSnapshot>;
  terminateSession(sessionId: string): Promise<DevinSessionSnapshot>;
}

export const DEVIN_AGENT = Symbol('DEVIN_AGENT');
