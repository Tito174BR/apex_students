import { describe, expect, it } from 'vitest';
import {
  FEEDBACK_MESSAGE_MAX,
  FEEDBACK_MESSAGE_MIN,
  validateFeedback,
} from './feedback.js';

describe('validateFeedback', () => {
  it('aceita tipo, texto e a rota onde a pessoa estava', () => {
    expect(
      validateFeedback({
        category: 'bug',
        message: '  A tela travou ao enviar. ',
        page: '/flashcards',
      }),
    ).toEqual({
      category: 'bug',
      message: 'A tela travou ao enviar.',
      page: '/flashcards',
    });
  });

  it('exige um dos quatro tipos', () => {
    for (const category of ['spam', '', undefined, 3]) {
      expect(() =>
        validateFeedback({ category, message: 'mensagem válida' }),
      ).toThrow('tipo');
    }
  });

  it('exige texto de tamanho razoável', () => {
    expect(() =>
      validateFeedback({ category: 'outro', message: 'oi' }),
    ).toThrow(String(FEEDBACK_MESSAGE_MIN));
    expect(() =>
      validateFeedback({ category: 'outro', message: '   ' }),
    ).toThrow();
    expect(() =>
      validateFeedback({
        category: 'outro',
        message: 'x'.repeat(FEEDBACK_MESSAGE_MAX + 1),
      }),
    ).toThrow('2000');
    expect(() =>
      validateFeedback({ category: 'outro', message: 42 }),
    ).toThrow();
  });

  it('guarda só o caminho da página, sem parâmetros nem fragmento', () => {
    expect(
      validateFeedback({
        category: 'sugestao',
        message: 'gostei muito',
        page: '/u/ana-0001?token=abc#x',
      }).page,
    ).toBe('/u/ana-0001');
  });

  it('descarta página que não é uma rota do app', () => {
    for (const page of [
      'https://outro.site/x',
      'javascript:alert(1)',
      '',
      undefined,
      7,
    ]) {
      expect(
        validateFeedback({ category: 'elogio', message: 'tudo certo', page })
          .page,
      ).toBeNull();
    }
  });

  it('colapsa linhas em branco demais', () => {
    expect(
      validateFeedback({ category: 'bug', message: 'linha 1\n\n\n\n\nlinha 2' })
        .message,
    ).toBe('linha 1\n\nlinha 2');
  });
});
