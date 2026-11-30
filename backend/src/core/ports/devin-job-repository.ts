import type { DevinJobKind, DevinJobStatus } from '../devin/devin-job.js';

export interface DevinJob {
  id: string;
  requestedBy: string | null;
  kind: DevinJobKind;
  title: string;
  instructions: string;
  status: DevinJobStatus;
  remoteSessionId: string | null;
  remoteUrl: string | null;
  remoteStatus: string | null;
  statusDetail: string | null;
  acusConsumed: number;
  structuredOutput: Record<string, unknown> | null;
  pullRequests: Array<{ url: string; state: string | null }>;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface DevinJobRepository {
  create(input: {
    id: string;
    adminId: string;
    kind: DevinJobKind;
    title: string;
    instructions: string;
    reason: string;
  }): Promise<DevinJob>;
  list(adminId: string, limit: number): Promise<DevinJob[]>;
  find(adminId: string, id: string): Promise<DevinJob | null>;
  updateRemote(
    adminId: string,
    id: string,
    patch: {
      status: DevinJobStatus;
      remoteSessionId?: string;
      remoteUrl?: string;
      remoteStatus?: string;
      statusDetail?: string | null;
      acusConsumed?: number;
      structuredOutput?: Record<string, unknown> | null;
      pullRequests?: Array<{ url: string; state: string | null }>;
      error?: string | null;
      completed?: boolean;
    },
  ): Promise<DevinJob | null>;
  recordCancellation(
    adminId: string,
    id: string,
    reason: string,
  ): Promise<void>;
}

export const DEVIN_JOB_REPOSITORY = Symbol('DEVIN_JOB_REPOSITORY');
