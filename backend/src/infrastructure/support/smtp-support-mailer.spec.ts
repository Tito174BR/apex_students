import { describe, expect, it, vi } from 'vitest';
import type { EmailConfig } from '../../platform/config/email-config.js';
import { SmtpSupportMailer } from './smtp-support-mailer.js';

const config: EmailConfig = {
  smtp: {
    host: 'smtp',
    port: 587,
    secure: false,
    requireTls: false,
    verifyOnStart: false,
    connectionTimeoutMs: 10_000,
    socketTimeoutMs: 30_000,
  },
  from: 'Apex Student <suporte@sistemasapex.com.br>',
  appUrl: 'https://app',
  supportEmail: 'suporte@sistemasapex.com.br',
};

describe('SmtpSupportMailer', () => {
  it('envia a resposta com protocolo no assunto e escapa o HTML', async () => {
    const sendMail = vi.fn().mockResolvedValue(undefined);
    await new SmtpSupportMailer(config, { sendMail }).sendReply({
      to: 'ana@exemplo.com',
      name: '<Ana>',
      subject: 'Login',
      body: 'Oi <b>x</b>\n\nSegundo parágrafo',
      ticketId: 'abcdef12-0000-4000-8000-000000000000',
    });
    const mail = sendMail.mock.calls[0]![0];
    expect(mail.to).toBe('ana@exemplo.com');
    expect(mail.replyTo).toBe('suporte@sistemasapex.com.br');
    expect(mail.subject).toBe('Re: Login [ABCDEF12]');
    expect(mail.html).toContain('&lt;Ana&gt;');
    expect(mail.html).not.toContain('<b>x</b>');
    expect(mail.text).toContain('Protocolo ABCDEF12');
  });

  it('sem SMTP nem transporte não nasce', () => {
    expect(() => new SmtpSupportMailer({ ...config, smtp: null })).toThrow(
      'SMTP',
    );
  });
});
