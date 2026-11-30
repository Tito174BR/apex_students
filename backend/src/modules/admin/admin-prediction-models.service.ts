import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type {
  PredictionModelRepository,
  PredictionModelSummary,
} from '../../core/ports/prediction-model-repository.js';
import { validateReason } from '../../core/admin/admin-policy.js';
import {
  NotEnoughTrainingDataError,
  trainAndEvaluate,
} from '../../core/study/correctness-model.js';

export class PredictionModelError extends Error {
  constructor(
    readonly code: 'UNAVAILABLE' | 'NOT_FOUND' | 'CONFLICT' | 'NOT_ENOUGH_DATA',
    message: string,
  ) {
    super(message);
  }
}

/** Revisão humana do modelo de acerto (BR-STUDY-013): treinar gera candidato; promover é decisão do ADMIN. */
export class AdminPredictionModelsService {
  constructor(private readonly repository: PredictionModelRepository | null) {}

  async list(): Promise<PredictionModelSummary[]> {
    return this.available().list();
  }

  // shortcut: treina na própria requisição com todas as sessões em memória; mover para job do worker quando o volume deixar a chamada lenta.
  async train(
    account: AuthAccount,
    body: unknown,
  ): Promise<PredictionModelSummary> {
    const repository = this.available();
    const { version, reason } = fields(body);
    if (typeof version !== 'string') throw new Error('version is required');
    const why = validateReason(reason);
    if ((await repository.list()).some((m) => m.version === version)) {
      throw new PredictionModelError(
        'CONFLICT',
        'model version already exists',
      );
    }
    const report = trainOrExplain(await repository.trainingSamples(), version);
    await repository.saveCandidate(report, account.id, why);
    const { model: _model, ...metrics } = report;
    return {
      version,
      status: 'CANDIDATE',
      metrics,
      trainedAt: new Date().toISOString(),
      promotedAt: null,
      promotedBy: null,
    };
  }

  /** O ADMIN vem da sessão autenticada; o repository ainda confere papel e elegibilidade na transação. */
  async promote(
    account: AuthAccount,
    version: string,
    body: unknown,
  ): Promise<void> {
    const repository = this.available();
    const why = validateReason(fields(body).reason);
    const model = (await repository.list()).find((m) => m.version === version);
    if (!model || model.status !== 'CANDIDATE') {
      throw new PredictionModelError('NOT_FOUND', 'candidate model not found');
    }
    if (!model.metrics.eligible) {
      throw new PredictionModelError(
        'CONFLICT',
        'candidate did not beat the baseline on the holdout',
      );
    }
    await repository.promote(version, account.id, why);
  }

  private available(): PredictionModelRepository {
    if (!this.repository) {
      throw new PredictionModelError(
        'UNAVAILABLE',
        'database is not configured',
      );
    }
    return this.repository;
  }
}

function trainOrExplain(
  samples: Parameters<typeof trainAndEvaluate>[0],
  version: string,
) {
  try {
    return trainAndEvaluate(samples, version);
  } catch (error) {
    if (!(error instanceof NotEnoughTrainingDataError)) throw error;
    throw new PredictionModelError(
      'NOT_ENOUGH_DATA',
      `Ainda não dá para treinar: há ${error.sessions} sessão(ões) com questões respondidas e o treino precisa de pelo menos ${error.needed} (as 20% mais recentes ficam separadas para avaliar). Espere os alunos estudarem mais.`,
    );
  }
}

function fields(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null
    ? (body as Record<string, unknown>)
    : {};
}
