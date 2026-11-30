import { BadRequestException } from '@nestjs/common';
import type { StudyPlanRepository } from '../../core/ports/study-plan-repository.js';
import { StudyPlanService } from './study-plan.service.js';

const account = { id: '00000000-0000-4000-8000-000000000001', role: 'STUDENT' };

describe('StudyPlanService', () => {
  it('salva só plano válido e devolve o que foi guardado', async () => {
    const save = vi.fn<StudyPlanRepository['save']>(async (_a, plan) => ({
      plan,
      updatedAt: '2026-10-16T12:00:00.000Z',
    }));
    const service = new StudyPlanService({ find: async () => null, save });
    const stored = await service.save(account, {
      answers: { goals: ['enem'], primaryGoal: 'enem' },
      objectives: [{ id: 'obj-enem', goal: 'enem', configured: true }],
    });
    expect(stored.plan.objectives[0]).toMatchObject({
      id: 'obj-enem',
      palette: 'sky',
    });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('plano inválido vira 400 sem tocar no banco', () => {
    const save = vi.fn<StudyPlanRepository['save']>();
    const service = new StudyPlanService({ find: async () => null, save });
    expect(() =>
      service.save(account, { answers: {}, objectives: [] }),
    ).toThrow(BadRequestException);
    expect(save).not.toHaveBeenCalled();
  });

  it('aplica o limite de objetivos do plano da conta autenticada', async () => {
    const save = vi.fn<StudyPlanRepository['save']>(async (_a, plan) => ({
      plan,
      updatedAt: '2026-10-18T12:00:00.000Z',
    }));
    const service = new StudyPlanService({ find: async () => null, save });
    const goals = ['enem', 'concurso', 'tecnico'];
    const body = {
      answers: { goals, primaryGoal: 'enem' },
      objectives: goals.map((goal) => ({
        id: `obj-${goal}`,
        goal,
        configured: true,
      })),
    };

    expect(() => service.save(account, body)).toThrow(BadRequestException);
    await expect(
      service.save({ ...account, plan: 'pro' }, body),
    ).resolves.toMatchObject({ plan: { objectives: expect.any(Array) } });
  });
});
