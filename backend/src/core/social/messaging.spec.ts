import {
  canSendDirect,
  canUseGroupChat,
  MESSAGE_MAX,
  validateMessage,
} from './messaging.js';
import { validateImage } from './media.js';

describe('mensagens', () => {
  it('valida texto', () => {
    expect(validateMessage('  oi ')).toBe('oi');
    expect(() => validateMessage('')).toThrow();
    expect(() => validateMessage('x'.repeat(MESSAGE_MAX + 1))).toThrow();
  });

  it('direta só entre amigos; grupo só membros', () => {
    expect(
      canSendDirect({ senderId: 'a', recipientId: 'b', areFriends: true }),
    ).toBe(true);
    expect(
      canSendDirect({ senderId: 'a', recipientId: 'b', areFriends: false }),
    ).toBe(false);
    expect(
      canSendDirect({ senderId: 'a', recipientId: 'a', areFriends: true }),
    ).toBe(false);
    expect(canUseGroupChat(false)).toBe(false);
  });
});

describe('imagens', () => {
  it('aceita data URL de imagem dentro do limite e null para remover', () => {
    expect(validateImage('data:image/jpeg;base64,AAAA', 'avatar')).toBe(
      'data:image/jpeg;base64,AAAA',
    );
    expect(validateImage(null, 'cover')).toBeNull();
    expect(() => validateImage('https://x.com/a.jpg', 'avatar')).toThrow();
    expect(() =>
      validateImage('data:image/svg+xml;base64,AAAA', 'avatar'),
    ).toThrow();
    expect(() =>
      validateImage(`data:image/png;base64,${'A'.repeat(300_000)}`, 'avatar'),
    ).toThrow();
  });
});
