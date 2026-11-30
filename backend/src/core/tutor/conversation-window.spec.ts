import {
  selectConversationWindow,
  type ConversationTurn,
} from './conversation-window.js';

const turn = (
  role: ConversationTurn['role'],
  content: string,
): ConversationTurn => ({ role, content });

describe('selectConversationWindow', () => {
  it('mantém a conversa em ordem cronológica', () => {
    const history = [
      turn('user', 'a'),
      turn('assistant', 'b'),
      turn('user', 'c'),
    ];
    expect(selectConversationWindow(history)).toEqual(history);
  });

  it('prioriza as mensagens mais recentes dentro do limite de mensagens', () => {
    const history = [
      turn('user', '1'),
      turn('assistant', '2'),
      turn('user', '3'),
      turn('assistant', '4'),
    ];
    expect(
      selectConversationWindow(history, { maxTurns: 2, maxChars: 100 }),
    ).toEqual([turn('user', '3'), turn('assistant', '4')]);
  });

  it('para no limite de caracteres e nunca começa com resposta do tutor', () => {
    const history = [
      turn('user', 'pergunta longa'),
      turn('assistant', 'resposta'),
      turn('user', 'oi'),
    ];
    // "resposta" + "oi" cabem, "pergunta longa" não; aí a resposta órfã sai.
    expect(
      selectConversationWindow(history, { maxTurns: 10, maxChars: 12 }),
    ).toEqual([turn('user', 'oi')]);
  });

  it('ignora mensagens vazias e apara espaços', () => {
    expect(
      selectConversationWindow([turn('user', '  '), turn('user', '  x  ')]),
    ).toEqual([turn('user', 'x')]);
  });

  it('valida os limites', () => {
    expect(() =>
      selectConversationWindow([], { maxTurns: -1, maxChars: 10 }),
    ).toThrow('maxTurns');
  });
});
