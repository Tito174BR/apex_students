import { createTransport, type Transporter } from 'nodemailer';
import type { EmailConfig } from '../../platform/config/email-config.js';
import { EMAIL_LOGO_BASE64 } from './email-logo.js';

export type MailTransport = Pick<Transporter, 'sendMail'> &
  Partial<Pick<Transporter, 'verify'>>;

/** One hardened SMTP transport contract shared by account and support mail. */
export function createSmtpMailTransport(config: EmailConfig): Transporter {
  if (!config.smtp) throw new Error('SMTP não configurado');
  const transport = createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    requireTLS: config.smtp.requireTls,
    connectionTimeout: config.smtp.connectionTimeoutMs,
    greetingTimeout: config.smtp.connectionTimeoutMs,
    socketTimeout: config.smtp.socketTimeoutMs,
    tls: { minVersion: 'TLSv1.2' },
    ...(config.smtp.user
      ? {
          auth: {
            user: config.smtp.user,
            pass: config.smtp.password ?? '',
          },
        }
      : {}),
  });
  transport.use('compile', attachInlineLogo);
  return transport;
}

/** O layout dos e-mails referencia `cid:apex-logo`; o logo vai junto, sem depender de URL pública. */
export function attachInlineLogo(
  mail: { data: { html?: unknown; attachments?: unknown } },
  done: () => void,
): void {
  if (
    typeof mail.data.html === 'string' &&
    mail.data.html.includes('cid:apex-logo')
  ) {
    mail.data.attachments = [
      ...(Array.isArray(mail.data.attachments) ? mail.data.attachments : []),
      {
        filename: 'logo-apex.png',
        content: Buffer.from(EMAIL_LOGO_BASE64, 'base64'),
        cid: 'apex-logo',
        contentType: 'image/png',
      },
    ];
  }
  done();
}

export async function verifySmtpTransport(
  transport: MailTransport,
): Promise<void> {
  if (!transport.verify) throw new Error('Transporte SMTP não suporta verify');
  await transport.verify();
}
