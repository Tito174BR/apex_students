import { parseLensRequest } from './lens-request.js';

describe('parseLensRequest', () => {
  it.each(['EXPLAIN', 'SUMMARIZE', 'QUESTION'] as const)(
    'accepts the %s action',
    (action) => {
      expect(
        parseLensRequest({ action, content: '  Funções do primeiro grau  ' }),
      ).toEqual({
        action,
        content: 'Funções do primeiro grau',
      });
    },
  );

  it('rejects an unsupported action', () => {
    expect(() =>
      parseLensRequest({ action: 'SAVE', content: 'Funções' }),
    ).toThrow('action');
  });

  it('rejects empty or oversized content', () => {
    expect(() =>
      parseLensRequest({ action: 'EXPLAIN', content: '  ' }),
    ).toThrow('content');
    expect(() =>
      parseLensRequest({ action: 'EXPLAIN', content: 'a'.repeat(12_001) }),
    ).toThrow('content');
  });
});
