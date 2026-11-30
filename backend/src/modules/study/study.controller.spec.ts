import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { CognitionRepository } from '../../core/ports/cognition-repository.js';
import { StudyController } from './study.controller.js';

const account = {
  id: '00000000-0000-4000-8000-000000000001',
  role: 'STUDENT',
} as AuthAccount;
const SESSION = '00000000-0000-4000-8000-000000000002';
const CONCEPT = '00000000-0000-4000-8000-000000000003';
const signals = {
  mastery: 0.8,
  retention: 0.4,
  prerequisiteMastery: 0.9,
  misconceptionCount: 0,
  reviewDue: false,
};

function repository(overrides: Partial<CognitionRepository>) {
  return {
    recordDecision: vi.fn(),
    confirmMisconception: vi.fn(),
    updateMisconceptionStatus: vi.fn(),
    ...overrides,
  } as CognitionRepository;
}

describe('StudyController', () => {
  it('grava a decisão explicável da conta autenticada', async () => {
    const recordDecision = vi.fn().mockResolvedValue({ id: 'decision-1' });
    const controller = new StudyController(repository({ recordDecision }));

    await expect(
      controller.recordDecision(account, { sessionId: SESSION, ...signals }),
    ).resolves.toEqual({ id: 'decision-1' });
    expect(recordDecision).toHaveBeenCalledWith(
      account,
      SESSION,
      signals,
      expect.objectContaining({ activity: 'REVIEW' }),
    );
  });

  it('sessão de outro aluno vira 404', async () => {
    const controller = new StudyController(
      repository({ recordDecision: vi.fn().mockResolvedValue(null) }),
    );
    await expect(
      controller.recordDecision(account, { sessionId: SESSION, ...signals }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('recusa sessionId que não é UUID antes de ir ao banco', async () => {
    const recordDecision = vi.fn();
    const controller = new StudyController(repository({ recordDecision }));
    await expect(
      controller.recordDecision(account, { sessionId: 'x', ...signals }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(recordDecision).not.toHaveBeenCalled();
  });

  it('confirma só a hipótese explícita, com a descrição aparada', async () => {
    const confirmMisconception = vi
      .fn()
      .mockResolvedValue({ id: 'm-1', status: 'CONFIRMED' });
    const controller = new StudyController(
      repository({ confirmMisconception }),
    );

    await controller.confirmMisconception(account, {
      conceptId: CONCEPT,
      description: '  Confunde numerador e denominador.  ',
      confidence: 0.8,
    });

    expect(confirmMisconception).toHaveBeenCalledWith(account, {
      conceptId: CONCEPT,
      description: 'Confunde numerador e denominador.',
      confidence: 0.8,
    });
  });

  it('conceito inexistente vira 404', async () => {
    const controller = new StudyController(
      repository({ confirmMisconception: vi.fn().mockResolvedValue(null) }),
    );
    await expect(
      controller.confirmMisconception(account, {
        conceptId: CONCEPT,
        description: 'Confunde numerador e denominador.',
        confidence: 0.8,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sem banco responde 503', async () => {
    await expect(
      new StudyController(null).updateMisconception(account, CONCEPT, {
        status: 'RESOLVED',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('Radar do Futuro funciona sem conta', () => {
    const forecast = new StudyController(null).retentionForecast({
      mastery: 0.6,
      retention: 0.5,
      daysUntilGoal: 30,
    });
    expect(forecast).toBeTruthy();
  });
});
