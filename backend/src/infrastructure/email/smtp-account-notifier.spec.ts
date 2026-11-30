import { describe, expect, it, vi } from 'vitest';
import { SmtpAccountNotifier } from './smtp-account-notifier.js';
import { loadEmailConfig } from '../../platform/config/email-config.js';

describe('SmtpAccountNotifier', () => {
  it('envia o e-mail de verificação com remetente, resposta para o suporte e link', async () => {
    const sendMail = vi.fn().mockResolvedValue({});
    const config = loadEmailConfig({
      APP_PUBLIC_URL: 'https://app.sistemasapex.com.br',
    });
    const notifier = new SmtpAccountNotifier(config, { sendMail });

    await notifier.sendEmailVerification({
      email: 'maria@exemplo.com',
      name: 'Maria Souza',
      token: 'tok123',
    });

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'Apex Student <suporte@sistemasapex.com.br>',
        to: 'maria@exemplo.com',
        replyTo: 'suporte@sistemasapex.com.br',
        subject: 'Confirme seu e-mail no Apex Student',
        html: expect.stringContaining(
          'https://app.sistemasapex.com.br/verificar-email?token=tok123',
        ),
        text: expect.stringContaining('verificar-email?token=tok123'),
      }),
    );
  });

  it('lembrete de cobrança leva a Planos no app e nunca pede dados do cartão', async () => {
    const sendMail = vi.fn().mockResolvedValue({});
    const notifier = new SmtpAccountNotifier(
      loadEmailConfig({ APP_PUBLIC_URL: 'https://app.sistemasapex.com.br' }),
      { sendMail },
    );

    await notifier.sendPaymentReminder({
      email: 'maria@exemplo.com',
      name: '<b>Maria</b> Souza',
      planName: 'Pro',
      method: 'PIX',
    });

    const mail = sendMail.mock.calls[0]![0];
    expect(mail).toMatchObject({
      to: 'maria@exemplo.com',
      subject: 'Seu pagamento do plano Pro está pendente',
    });
    expect(mail.html).toContain('https://app.sistemasapex.com.br/planos');
    expect(mail.text).toContain('Nunca pedimos dados do cartão');
    expect(mail.html).not.toContain('<b>');
  });

  it('sem SMTP configurado nem transporte, não nasce', () => {
    expect(() => new SmtpAccountNotifier(loadEmailConfig({}))).toThrow(
      'SMTP não configurado',
    );
  });

  it('valida a conexão do transporte sem enviar mensagem', async () => {
    const verify = vi.fn().mockResolvedValue(true);
    const notifier = new SmtpAccountNotifier(loadEmailConfig({}), {
      sendMail: vi.fn(),
      verify,
    });

    await notifier.verifyConnection();

    expect(verify).toHaveBeenCalledOnce();
  });

  it('send() limpa o HTML do admin, envia anexos e devolve o que foi enviado', async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: '<m@x>' });
    const config = loadEmailConfig({
      SMTP_HOST: 'smtp.exemplo.com',
      SMTP_PORT: '587',
      SMTP_USER: 'suporte@sistemasapex.com.br',
      SMTP_PASSWORD: 'x',
      SMTP_FROM: 'Apex Student <suporte@sistemasapex.com.br>',
      APP_PUBLIC_URL: 'https://app.sistemasapex.com.br',
    });
    const sent = await new SmtpAccountNotifier(config, { sendMail }).send({
      to: 'a@b.com',
      cc: null,
      subject: 'Aviso',
      html: '<p onclick="x()">Oi</p>',
      attachments: [{ filename: 'a.pdf', content: Buffer.from('x') }],
    });
    const mail = sendMail.mock.calls[0]![0];
    expect(mail.html).not.toContain('onclick');
    expect(mail.attachments).toHaveLength(1);
    expect(sent).toEqual({
      messageId: '<m@x>',
      html: mail.html,
      text: mail.text,
    });
  });
});
