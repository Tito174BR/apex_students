import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type {
  PredictionModelRepository,
  PredictionModelSummary,
} from '../../core/ports/prediction-model-repository.js';
import {
  AdminPredictionModelsService,
  PredictionModelError,
} from './admin-prediction-models.service.js';

const admin = { id: '00000000-0000-4000-8000-0000000000aa' } as AuthAccount;
const metrics = { sessions: 1, questions: 10, logLoss: 0.5, brier: 0.2 };

function summary(
  version: string,
  status: PredictionModelSummary['status'],
  eligible: boolean,
): PredictionModelSummary {
  return {
    version,
    status,
    metrics: {
      trainedOn: metrics,
      holdout: metrics,
      baselineHoldout: metrics,
      eligible,
      reason: eligible ? 'ok' : 'não',
    },
    trainedAt: '2026-11-01T00:00:00.000Z',
    promotedAt: null,
    promotedBy: null,
  };
}

function repo(models: PredictionModelSummary[]) {
  return {
    active: vi.fn(),
    list: vi.fn(async () => models),
    trainingSamples: vi.fn(async () => [
      { before: null, at: '2026-01-01T00:00:00.000Z', correct: 6, total: 10 },
      { before: null, at: '2026-01-02T00:00:00.000Z', correct: 7, total: 10 },
    ]),
    saveCandidate: vi.fn(async () => undefined),
    promote: vi.fn(async () => undefined),
  } satisfies PredictionModelRepository;
}

describe('AdminPredictionModelsService (BR-STUDY-013)', () => {
  it('treinar grava só candidato e devolve as métricas sem os pesos', async () => {
    const repository = repo([]);
    const result = await new AdminPredictionModelsService(repository).train(
      admin,
      { version: 'v1', reason: 'Fechamento do mês' },
    );
    expect(result).toMatchObject({ version: 'v1', status: 'CANDIDATE' });
    expect(result.metrics.eligible).toBe(false);
    expect(result.metrics).not.toHaveProperty('model');
    expect(repository.saveCandidate).toHaveBeenCalledWith(
      expect.objectContaining({ eligible: false }),
      admin.id,
      'Fechamento do mês',
    );
    expect(repository.promote).not.toHaveBeenCalled();
  });

  it('recusa versão repetida, inválida ou sem motivo antes de treinar', async () => {
    const repository = repo([summary('v1', 'RETIRED', true)]);
    const service = new AdminPredictionModelsService(repository);
    const reason = 'Fechamento do mês';
    await expect(
      service.train(admin, { version: 'v1', reason }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    await expect(
      service.train(admin, { version: 'V 1', reason }),
    ).rejects.toThrow(/invalid model version/);
    await expect(service.train(admin, { reason })).rejects.toThrow(
      /version is required/,
    );
    await expect(service.train(admin, { version: 'v2' })).rejects.toThrow();
    expect(repository.saveCandidate).not.toHaveBeenCalled();
  });

  it('sem sessões suficientes, explica em português quantas há e quantas faltam', async () => {
    const repository = repo([]);
    repository.trainingSamples.mockResolvedValueOnce([
      { before: null, at: '2026-01-01T00:00:00.000Z', correct: 6, total: 10 },
    ]);
    await expect(
      new AdminPredictionModelsService(repository).train(admin, {
        version: 'v1',
        reason: 'Fechamento do mês',
      }),
    ).rejects.toMatchObject({
      code: 'NOT_ENOUGH_DATA',
      message: expect.stringMatching(/há 1 sessão.*pelo menos 2/),
    });
    expect(repository.saveCandidate).not.toHaveBeenCalled();
  });

  it('promove com o ADMIN da sessão e só candidato elegível', async () => {
    const repository = repo([
      summary('ok', 'CANDIDATE', true),
      summary('fraco', 'CANDIDATE', false),
      summary('velho', 'RETIRED', true),
    ]);
    const service = new AdminPredictionModelsService(repository);
    const body = { reason: 'Supera a base' };
    await expect(service.promote(admin, 'ok', {})).rejects.toThrow();
    await service.promote(admin, 'ok', body);
    expect(repository.promote).toHaveBeenCalledWith(
      'ok',
      admin.id,
      'Supera a base',
    );
    await expect(service.promote(admin, 'fraco', body)).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    await expect(service.promote(admin, 'velho', body)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(repository.promote).toHaveBeenCalledOnce();
  });

  it('sem banco responde indisponível', async () => {
    await expect(
      new AdminPredictionModelsService(null).list(),
    ).rejects.toBeInstanceOf(PredictionModelError);
  });
});
