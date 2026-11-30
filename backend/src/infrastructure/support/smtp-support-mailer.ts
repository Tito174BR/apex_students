import type { SupportMailer } from '../../core/ports/support-repository.js';
import type { EmailConfig } from '../../platform/config/email-config.js';
import {
  createSmtpMailTransport,
  type MailTransport,
} from '../email/smtp-transport.js';
import { renderSupportReplyEmail } from '../email/email-templates.js';

/** Envia a resposta da equipe ao e-mail de quem abriu o ticket. */
export class SmtpSupportMailer implements SupportMailer {
  private readonly transport: MailTransport;

  constructor(
    private readonly config: EmailConfig,
    transport?: MailTransport,
  ) {
    if (!transport && !config.smtp) throw new Error('SMTP não configurado');
    this.transport = transport ?? createSmtpMailTransport(config);
  }

  async sendReply(input: {
    to: string;
    name: string;
    subject: string;
    body: string;
    ticketId: string;
  }): Promise<void> {
    const content = renderSupportReplyEmail({
      ...input,
      branding: {
        appUrl: this.config.appUrl,
        supportEmail: this.config.supportEmail,
      },
    });
    await this.transport.sendMail({
      from: this.config.from,
      to: input.to,
      replyTo: this.config.supportEmail,
      subject: content.subject,
      text: content.text,
      html: content.html,
    });
  }
}
