import { randomUUID } from 'node:crypto';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type {
  DevinAgent,
  DevinSessionSnapshot,
} from '../../core/ports/devin-agent.js';
import type {
  DevinJob,
  DevinJobRepository,
} from '../../core/ports/devin-job-repository.js';
import type { DevinJobStatus } from '../../core/devin/devin-job.js';
import {
  validateDevinJobRequest,
  validateDevinReason,
  validateJobId,
} from '../../core/devin/devin-job.js';

export class DevinIntegrationError extends Error {
  constructor(
    public readonly code: 'UNAVAILABLE' | 'NOT_FOUND' | 'CONFLICT' | 'EXTERNAL',
    message: string,
  ) {
    super(message);
  }
}

const TERMINAL = new Set<DevinJobStatus>(['SUCCEEDED', 'FAILED', 'CANCELLED']);

export class AdminDevinService {
  constructor(
    private readonly repository: DevinJobRepository | null,
    private readonly agent: DevinAgent | null,
  ) {}

  async create(account: AuthAccount, body: unknown): Promise<DevinJob> {
    const { repository, agent } = this.available();
    const request = validateDevinJobRequest(body);
    const id = randomUUID();
    await repository.create({
      id,
      adminId: account.id,
      ...request,
    });
    try {
      const session = await agent.createSession({
        kind: request.kind,
        title: request.title,
        prompt: request.instructions,
      });
      return (
        (await repository.updateRemote(
          account.id,
          id,
          snapshotPatch(session),
        )) ?? this.notFound()
      );
    } catch (error) {
      const message = externalMessage(error);
      await repository.updateRemote(account.id, id, {
        status: 'FAILED',
        error: message,
        completed: true,
      });
      throw new DevinIntegrationError('EXTERNAL', message);
    }
  }

  async list(account: AuthAccount, rawLimit: unknown): Promise<DevinJob[]> {
    const { repository } = this.available();
    const parsed = rawLimit === undefined ? 50 : Number(rawLimit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      throw new Error('limit must be an integer between 1 and 100');
    }
    return repository.list(account.id, parsed);
  }

  async detail(account: AuthAccount, rawId: string): Promise<DevinJob> {
    const { repository, agent } = this.available();
    const id = validateJobId(rawId);
    const job = await repository.find(account.id, id);
    if (!job) return this.notFound();
    if (TERMINAL.has(job.status) || !job.remoteSessionId) return job;
    try {
      const session = await agent.getSession(job.remoteSessionId);
      return (
        (await repository.updateRemote(
          account.id,
          id,
          snapshotPatch(session),
        )) ?? this.notFound()
      );
    } catch (error) {
      throw new DevinIntegrationError('EXTERNAL', externalMessage(error));
    }
  }

  async cancel(
    account: AuthAccount,
    rawId: string,
    body: unknown,
  ): Promise<DevinJob> {
    const { repository, agent } = this.available();
    const id = validateJobId(rawId);
    const reason = validateDevinReason(
      isRecord(body) ? body.reason : undefined,
    );
    const job = await repository.find(account.id, id);
    if (!job) return this.notFound();
    if (TERMINAL.has(job.status)) {
      throw new DevinIntegrationError(
        'CONFLICT',
        'Devin job is already finished',
      );
    }
    if (!job.remoteSessionId) {
      throw new DevinIntegrationError(
        'CONFLICT',
        'Devin session was not created',
      );
    }
    try {
      const session = await agent.terminateSession(job.remoteSessionId);
      const updated = await repository.updateRemote(account.id, id, {
        ...snapshotPatch(session),
        status: 'CANCELLED',
        completed: true,
      });
      await repository.recordCancellation(account.id, id, reason);
      return updated ?? this.notFound();
    } catch (error) {
      throw new DevinIntegrationError('EXTERNAL', externalMessage(error));
    }
  }

  private available(): {
    repository: DevinJobRepository;
    agent: DevinAgent;
  } {
    if (!this.repository || !this.agent) {
      throw new DevinIntegrationError(
        'UNAVAILABLE',
        'Devin integration is not configured',
      );
    }
    return { repository: this.repository, agent: this.agent };
  }

  private notFound(): never {
    throw new DevinIntegrationError('NOT_FOUND', 'Devin job not found');
  }
}

export function mapDevinStatus(snapshot: DevinSessionSnapshot): DevinJobStatus {
  if (snapshot.status === 'new' || snapshot.status === 'claimed')
    return 'STARTING';
  if (snapshot.status === 'running' || snapshot.status === 'resuming') {
    if (snapshot.statusDetail === 'finished') return 'SUCCEEDED';
    return snapshot.statusDetail === 'waiting_for_user' ||
      snapshot.statusDetail === 'waiting_for_approval'
      ? 'WAITING'
      : 'RUNNING';
  }
  if (snapshot.status === 'exit') return 'SUCCEEDED';
  if (
    snapshot.status === 'suspended' &&
    snapshot.statusDetail === 'user_request'
  ) {
    return 'CANCELLED';
  }
  return 'FAILED';
}

function snapshotPatch(snapshot: DevinSessionSnapshot) {
  const status = mapDevinStatus(snapshot);
  return {
    status,
    remoteSessionId: snapshot.sessionId,
    remoteUrl: snapshot.url,
    remoteStatus: snapshot.status,
    statusDetail: snapshot.statusDetail,
    acusConsumed: snapshot.acusConsumed,
    structuredOutput: snapshot.structuredOutput,
    pullRequests: snapshot.pullRequests,
    error:
      status === 'FAILED'
        ? snapshot.statusDetail || 'Devin session failed'
        : null,
    completed: TERMINAL.has(status),
  };
}

function externalMessage(error: unknown): string {
  const message =
    error instanceof Error ? error.message : 'Devin API request failed';
  return message.replace(/cog_[A-Za-z0-9_-]+/g, '[REDACTED]').slice(0, 1000);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
