import { normalizeStudyPlan } from './study-plan.js';

function objective(extra: Record<string, unknown> = {}) {
  return {
    id: 'obj-enem',
    goal: 'enem',
    focusId: null,
    focusLabel: '',
    subjects: ['matematica'],
    subjectTopics: { matematica: ['funcoes'] },
    configured: true,
    palette: 'sky',
    createdAt: '2026-10-16T12:00:00.000Z',
    ...extra,
  };
}

function plan(extra: Record<string, unknown> = {}) {
  return {
    answers: {
      name: ' Ana ',
      goals: ['enem'],
      primaryGoal: 'enem',
      weeklyHours: '3a7',
      timeToAchieve: '3a6meses',
    },
    objectives: [objective()],
    excludedDisciplines: {},
    activeObjectiveId: null,
    ...extra,
  };
}

describe('normalizeStudyPlan', () => {
  it('aceita o plano do onboarding e normaliza respostas', () => {
    const result = normalizeStudyPlan(plan());
    expect(result.answers).toMatchObject({
      name: 'Ana',
      goals: ['enem'],
      weeklyHours: '3a7',
      subjects: [],
    });
    expect(result.objectives[0]).toMatchObject({
      id: 'obj-enem',
      configured: true,
    });
  });

  it('exige objetivo principal configurado', () => {
    expect(() => normalizeStudyPlan(plan({ objectives: [] }))).toThrow(
      /pelo menos um/,
    );
    expect(() =>
      normalizeStudyPlan(
        plan({ objectives: [objective({ configured: false })] }),
      ),
    ).toThrow(/principal/);
  });

  it('limite da assinatura vale só para objetivos configurados', () => {
    const three = [
      objective(),
      objective({ id: 'obj-tecnico', goal: 'tecnico', focusId: 'tec-info' }),
      objective({ id: 'obj-concurso', goal: 'concurso', configured: false }),
    ];
    expect(
      normalizeStudyPlan(plan({ objectives: three })).objectives,
    ).toHaveLength(3);
    const tooMany = three.map((o) => ({ ...o, configured: true }));
    expect(() => normalizeStudyPlan(plan({ objectives: tooMany }))).toThrow(
      /até 2/,
    );
    expect(
      normalizeStudyPlan(plan({ objectives: tooMany }), 'pro').objectives,
    ).toHaveLength(3);
  });

  it('rejeita ids repetidos, tipo desconhecido e valores fora da lista', () => {
    expect(() =>
      normalizeStudyPlan(plan({ objectives: [objective(), objective()] })),
    ).toThrow(/repetidos/);
    expect(() =>
      normalizeStudyPlan(plan({ objectives: [objective({ goal: 'hacker' })] })),
    ).toThrow();
    expect(() =>
      normalizeStudyPlan(plan({ answers: { weeklyHours: '100h' } })),
    ).toThrow(/Horas/);
    expect(() =>
      normalizeStudyPlan(plan({ objectives: [objective({ palette: 'red' })] })),
    ).toThrow(/Tema/);
  });

  it('descarta disciplinas e objetivo ativo que não existem mais', () => {
    const result = normalizeStudyPlan(
      plan({
        excludedDisciplines: {
          'obj-enem': ['fisica'],
          'obj-velho': ['quimica'],
        },
        activeObjectiveId: 'obj-velho',
      }),
    );
    expect(result.excludedDisciplines).toEqual({ 'obj-enem': ['fisica'] });
    expect(result.activeObjectiveId).toBeNull();
  });

  it('rejeita entrada que não é objeto e ids com caracteres estranhos', () => {
    expect(() => normalizeStudyPlan(null)).toThrow();
    expect(() =>
      normalizeStudyPlan(
        plan({ objectives: [objective({ subjects: ['<script>'] })] }),
      ),
    ).toThrow();
  });
});
