import { describe, expect, it } from 'vitest';
import { validateDevinJobRequest } from './devin-job.js';

describe('validateDevinJobRequest', () => {
  it('normaliza uma tarefa administrativa válida', () => {
    expect(
      validateDevinJobRequest({
        kind: 'research',
        title: ' Analisar conteúdo ',
        instructions: ' Identifique as lacunas deste conteúdo educacional. ',
        reason: ' Revisão editorial ',
      }),
    ).toEqual({
      kind: 'RESEARCH',
      title: 'Analisar conteúdo',
      instructions: 'Identifique as lacunas deste conteúdo educacional.',
      reason: 'Revisão editorial',
    });
  });

  it.each([
    [
      {
        kind: 'OTHER',
        title: 'Título',
        instructions: 'x'.repeat(30),
        reason: 'motivo',
      },
    ],
    [
      {
        kind: 'RESEARCH',
        title: 'x',
        instructions: 'x'.repeat(30),
        reason: 'motivo',
      },
    ],
    [
      {
        kind: 'RESEARCH',
        title: 'Título',
        instructions: 'curto',
        reason: 'motivo',
      },
    ],
    [
      {
        kind: 'RESEARCH',
        title: 'Título',
        instructions: 'x'.repeat(30),
        reason: 'x',
      },
    ],
  ])('rejeita entrada inválida %#', (body) => {
    expect(() => validateDevinJobRequest(body)).toThrow();
  });
});
