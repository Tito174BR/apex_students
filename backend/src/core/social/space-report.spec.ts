import { describe, expect, it } from 'vitest';
import { spaceReportFeedback } from './space-report.js';

describe('denúncia de grupo/comunidade (BR-SOCIAL-016)', () => {
  it('monta o feedback com o nome do servidor, o motivo e o comentário', () => {
    const feedback = spaceReportFeedback({
      kind: 'group',
      id: 'g1',
      name: 'Revisão BB',
      reason: 'SPAM',
      comment: '  vendem curso  ',
    });
    expect(feedback.category).toBe('outro');
    expect(feedback.page).toBe('/grupos/g1');
    expect(feedback.message).toContain('Grupo denunciado — Spam');
    expect(feedback.message).toContain('Grupo: Revisão BB');
    expect(feedback.message).toContain('vendem curso');
  });

  it('comunidade usa a rota da comunidade e o comentário é opcional', () => {
    const feedback = spaceReportFeedback({
      kind: 'community',
      id: 'c1',
      name: 'ENEM',
      reason: 'ABUSE',
      comment: undefined,
    });
    expect(feedback.page).toBe('/c/c1');
    expect(feedback.message).not.toContain('Comentário');
  });

  it('recusa motivo desconhecido (inclusive nomes herdados do objeto)', () => {
    for (const reason of ['X', undefined, 'toString']) {
      expect(() =>
        spaceReportFeedback({
          kind: 'group',
          id: 'g1',
          name: 'N',
          reason,
          comment: '',
        }),
      ).toThrow('motivo');
    }
  });
});
