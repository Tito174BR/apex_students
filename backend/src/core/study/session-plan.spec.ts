import { buildSessionPlan, type SessionTopicRef } from './session-plan.js';

const topic: SessionTopicRef = {
  id: 'matematica:regra-de-tres',
  topic: 'Regra de três',
  discipline: 'Matemática',
};
const other = (n: number): SessionTopicRef => ({
  id: `fisica:t${n}`,
  topic: `Tópico ${n}`,
  discipline: 'Física',
});

describe('buildSessionPlan', () => {
  it('primeira sessão: sem aquecimento nem revisão; questões em 2 blocos de 25 min com pausa de 5', () => {
    const plan = buildSessionPlan({
      topic,
      completedSessions: 0,
      dueReviews: 0,
    });
    expect(plan.steps.map((s) => s.kind)).toEqual([
      'GUIDED_STUDY',
      'BREAK',
      'QUESTIONS',
      'BREAK',
      'QUESTIONS',
      'CORRECTION',
      'ERROR_LOG',
    ]);
    // A primeira etapa é o estudo guiado de 30 a 50 minutos (BR-STUDY-013).
    expect(plan.steps[0]).toMatchObject({
      title: 'Estudo guiado',
      minMinutes: 30,
      maxMinutes: 50,
    });
    const blocks = plan.steps.filter((s) => s.kind === 'QUESTIONS');
    expect(
      blocks.every((s) => s.minMinutes === 25 && s.maxMinutes === 25),
    ).toBe(true);
    expect(plan.steps[3]).toMatchObject({
      title: 'Pausa curta',
      minMinutes: 5,
    });
    expect(plan.minMinutes).toBe(30 + 10 + 25 + 5 + 25 + 20 + 10);
    expect(plan.maxMinutes).toBe(50 + 15 + 25 + 5 + 25 + 30 + 10);
  });

  it('com histórico e revisão vencida inclui R1 e R2', () => {
    const kinds = buildSessionPlan({
      topic,
      completedSessions: 2,
      dueReviews: 1,
    }).steps.map((s) => s.kind);
    expect(kinds[0]).toBe('RECALL');
    expect(kinds.at(-1)).toBe('SPACED_REVIEW');
    expect(kinds).toHaveLength(9);
  });

  it('prática intercalada: os blocos de questões alternam com no máximo dois outros assuntos', () => {
    const plan = buildSessionPlan({
      topic,
      completedSessions: 0,
      dueReviews: 0,
      interleaveWith: [topic, other(1), other(2), other(3)],
    });
    const questions = plan.steps.filter((s) => s.kind === 'QUESTIONS');
    expect(questions.map((s) => s.topic.id)).toEqual([
      topic.id,
      'fisica:t1',
      'fisica:t2',
    ]);
    expect(questions[1]!.title).toBe('Questões · Tópico 1');
    // Entre dois blocos de questões sempre há pausa curta (Pomodoro).
    const kinds = plan.steps.map((s) => s.kind).join();
    expect(kinds).not.toContain('QUESTIONS,QUESTIONS');
  });

  it('sem outros assuntos, tudo fica no principal', () => {
    const plan = buildSessionPlan({
      topic,
      completedSessions: 0,
      dueReviews: 0,
    });
    expect(plan.steps.every((s) => s.topic.id === topic.id)).toBe(true);
  });

  it('ids das etapas são únicos', () => {
    const plan = buildSessionPlan({
      topic,
      completedSessions: 3,
      dueReviews: 0,
    });
    const ids = plan.steps.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('a primeira etapa é o estudo guiado e fundamentos/parcial não a alteram', () => {
    const base = { topic, completedSessions: 0, dueReviews: 0 };
    const plain = buildSessionPlan(base);
    expect(plain.steps[0]!.kind).toBe('GUIDED_STUDY');
    // O estudo guiado já se adapta às respostas do aluno; a entrada não reescreve o roteiro.
    for (const entry of ['FOUNDATIONS', 'PARTIAL'] as const)
      expect(
        buildSessionPlan({ ...base, entry, focusConcepts: ['Razão'] }),
      ).toEqual(plain);
  });

  it('adapta a primeira sessão para entrada avançada', () => {
    const plan = buildSessionPlan({
      topic,
      completedSessions: 0,
      dueReviews: 0,
      entry: 'ADVANCED',
    });
    expect(plan.steps.some((step) => step.kind === 'THEORY')).toBe(false);
    expect(
      plan.steps
        .filter((step) => step.kind === 'QUESTIONS')
        .every((step) => step.description.includes('mais difíceis')),
    ).toBe(true);
    const examples = plan.steps.find((step) => step.kind === 'EXAMPLES');
    if (examples) expect(examples.description).toContain('transferência');
  });

  it('ignora a entrada depois da primeira sessão', () => {
    const original = buildSessionPlan({
      topic,
      completedSessions: 1,
      dueReviews: 0,
    });
    const withEntry = buildSessionPlan({
      topic,
      completedSessions: 1,
      dueReviews: 0,
      entry: 'ADVANCED',
      focusConcepts: ['Razão'],
    });
    expect(withEntry).toEqual(original);
  });

  it('rejeita contagens inválidas', () => {
    expect(() =>
      buildSessionPlan({
        topic,
        completedSessions: -1,
        dueReviews: 0,
      }),
    ).toThrow('completedSessions');
  });

  it('o estudo guiado só faz o questionário inicial na 1ª sessão; depois vai direto ao conteúdo', () => {
    const guided = (completedSessions: number) =>
      buildSessionPlan({ topic, completedSessions, dueReviews: 0 }).steps.find(
        (s) => s.kind === 'GUIDED_STUDY',
      )!;
    expect(guided(0).description).toContain('Responda o questionário');
    const later = guided(1).description;
    expect(later).toContain('direto ao conteúdo');
    expect(later).toContain('aquecimento');
    expect(later).not.toContain('Responda o questionário');
    expect(guided(1)).toMatchObject({ minMinutes: 30, maxMinutes: 50 });
  });
});
