import { describe, expect, it, vi } from 'vitest';
import { parseArgs, sendAndRecord } from './send-email.js';

const files: Record<string, string> = {
  'texto.md': 'Assunto: Parceria\n\nOlá, time!\n',
  'sem-assunto.md': 'Olá, time!\n',
  'corpo.html': '<p>Olá</p>',
};
const read = (path: string) => files[path]!;
const fakeDb = () => ({
  query: vi.fn().mockResolvedValue([]),
  transaction: vi.fn((work: (t: object) => Promise<unknown>) => work({})),
});

describe('email:send', () => {
  it('lê assunto, texto, HTML e destinatários', () => {
    const { email, messageId } = parseArgs(
      [
        '--to',
        'a@x.com, b@y.com',
        '--file',
        'texto.md',
        '--html',
        'corpo.html',
      ],
      read,
    );
    expect(email).toEqual({
      to: 'a@x.com, b@y.com',
      cc: null,
      subject: 'Parceria',
      text: 'Olá, time!',
      html: '<p>Olá</p>',
    });
    expect(messageId).toBeNull();
  });

  it('recusa e-mail inválido e texto sem assunto', () => {
    expect(() =>
      parseArgs(['--to', 'nao-e-email', '--file', 'texto.md'], read),
    ).toThrow('--to');
    expect(() =>
      parseArgs(['--to', 'a@x.com', '--cc', 'x', '--file', 'texto.md'], read),
    ).toThrow('--cc');
    expect(() =>
      parseArgs(['--to', 'a@x.com', '--file', 'sem-assunto.md'], read),
    ).toThrow('Assunto');
  });

  it('grava só depois de enviar, com o id da mensagem', async () => {
    const sequelize = fakeDb();
    const transport = {
      sendMail: vi.fn().mockResolvedValue({ messageId: '<m1>' }),
    };
    const { email } = parseArgs(
      ['--to', 'a@x.com', '--file', 'texto.md'],
      read,
    );
    await expect(
      sendAndRecord(sequelize as never, transport, 'Apex <s@a.com>', email),
    ).resolves.toBe('<m1>');
    expect(sequelize.query.mock.calls[0]![0]).toContain('SERVICE');
    expect(sequelize.query.mock.calls[1]![1].bind).toEqual([
      'a@x.com',
      null,
      'Parceria',
      'Olá, time!',
      null,
      '<m1>',
    ]);

    sequelize.query.mockClear();
    transport.sendMail.mockRejectedValueOnce(new Error('SMTP fora'));
    await expect(
      sendAndRecord(sequelize as never, transport, 'Apex <s@a.com>', email),
    ).rejects.toThrow('SMTP fora');
    expect(sequelize.query).not.toHaveBeenCalled();
  });

  it('com --message-id só registra, sem enviar', async () => {
    const sequelize = fakeDb();
    const { email, messageId } = parseArgs(
      ['--to', 'a@x.com', '--file', 'texto.md', '--message-id', '<antigo>'],
      read,
    );
    await expect(
      sendAndRecord(
        sequelize as never,
        null,
        'Apex <s@a.com>',
        email,
        messageId,
      ),
    ).resolves.toBe('<antigo>');
    expect(sequelize.query).toHaveBeenCalledTimes(2);
  });
});
