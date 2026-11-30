import {
  MAX_OBJECTIVES_BY_PLAN,
  validateNewObjective,
  type ObjectiveRef,
} from './objectives.js';

const tecnico = (focusId: string | null): ObjectiveRef => ({
  goal: 'tecnico',
  focusId,
});

describe('validateNewObjective', () => {
  it('aceita dois cursos técnicos diferentes', () => {
    expect(
      validateNewObjective(
        [tecnico('tecnico-seguranca-trabalho')],
        tecnico('tecnico-informatica'),
      ),
    ).toEqual({ ok: true });
  });

  it('recusa o mesmo curso duas vezes', () => {
    expect(
      validateNewObjective(
        [tecnico('tecnico-informatica')],
        tecnico('tecnico-informatica'),
      ),
    ).toMatchObject({ ok: false, reason: 'DUPLICATE' });
  });

  it('tipos sem foco (ENEM, reforço…) só entram uma vez', () => {
    expect(
      validateNewObjective([{ goal: 'enem', focusId: null }], {
        goal: 'enem',
        focusId: null,
      }),
    ).toMatchObject({ ok: false, reason: 'DUPLICATE' });
  });

  it('técnico e concurso exigem o curso/concurso', () => {
    expect(validateNewObjective([], tecnico(null))).toMatchObject({
      reason: 'FOCUS_REQUIRED',
      message: expect.stringContaining('curso'),
    });
    expect(
      validateNewObjective([], { goal: 'concurso', focusId: null }),
    ).toMatchObject({
      reason: 'FOCUS_REQUIRED',
      message: expect.stringContaining('concurso'),
    });
  });

  it('faculdade pode não ter curso definido', () => {
    expect(
      validateNewObjective([], { goal: 'faculdade-pos', focusId: null }),
    ).toEqual({ ok: true });
  });

  it('plano gratuito: no máximo 2 objetivos ao mesmo tempo', () => {
    const two = [tecnico('a'), tecnico('b')];
    expect(validateNewObjective(two, tecnico('c'))).toMatchObject({
      reason: 'LIMIT_REACHED',
      message: expect.stringContaining('gratuito'),
    });
    expect(validateNewObjective([tecnico('a')], tecnico('c'))).toEqual({
      ok: true,
    });
  });

  it('planos pagos liberam mais objetivos', () => {
    const two = [tecnico('a'), tecnico('b')];
    expect(validateNewObjective(two, tecnico('c'), 'pro')).toEqual({
      ok: true,
    });
    const fullPro = Array.from({ length: MAX_OBJECTIVES_BY_PLAN.pro }, (_, i) =>
      tecnico(`curso-${i}`),
    );
    expect(validateNewObjective(fullPro, tecnico('x'), 'pro')).toMatchObject({
      reason: 'LIMIT_REACHED',
    });
    expect(validateNewObjective(fullPro, tecnico('x'), 'apex')).toEqual({
      ok: true,
    });
  });

  it('o objetivo de conteúdo personalizado é único e ocupa uma vaga do plano', () => {
    const personal = (goal: 'livre' | 'reforco') => ({
      goal,
      focusId: 'conteudo-pessoal',
    });
    expect(validateNewObjective([], personal('livre'))).toEqual({ ok: true });
    // Mesmo trocando o tipo (livre/reforço), não vira dois.
    expect(
      validateNewObjective([personal('livre')], personal('reforco')),
    ).toMatchObject({ reason: 'DUPLICATE' });
    // Ocupa vaga: no gratuito (2), com 2 objetivos já não entra.
    expect(
      validateNewObjective([tecnico('a'), tecnico('b')], personal('livre')),
    ).toMatchObject({ reason: 'LIMIT_REACHED' });
    expect(validateNewObjective([tecnico('a')], personal('livre'))).toEqual({
      ok: true,
    });
  });
});
