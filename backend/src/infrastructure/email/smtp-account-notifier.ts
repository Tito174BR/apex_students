import type {
  AccountNotifier,
  SecurityAlertEvent,
} from '../../core/ports/account-notifier.js';
import type {
  AdminOutgoingEmail,
  AdminSentContent,
  ClosedBetaMailer,
} from '../../core/ports/admin-repository.js';
import type { PaymentReminderMailer } from '../../core/ports/billing-repository.js';
import type { TermsMailer } from '../../core/ports/terms-repository.js';
import type { EmailConfig } from '../../platform/config/email-config.js';
import {
  renderClosedBetaInviteEmail,
  renderAdminEmail,
  renderMfaCodeEmail,
  renderPasswordChangedEmail,
  renderPasswordResetEmail,
  renderPaymentReminderEmail,
  renderSecurityAlertEmail,
  renderTermsUpdatedEmail,
  renderVerificationEmail,
} from './email-templates.js';
import {
  createSmtpMailTransport,
  type MailTransport,
  verifySmtpTransport,
} from './smtp-transport.js';

/** Envia os e-mails da conta por SMTP; os textos vêm de `email-templates.ts`. */
export class SmtpAccountNotifier
  implements
    AccountNotifier,
    ClosedBetaMailer,
    PaymentReminderMailer,
    TermsMailer
{
  private readonly transport: MailTransport;

  constructor(
    private readonly config: EmailConfig,
    transport?: MailTransport,
  ) {
    if (!transport && !config.smtp) throw new Error('SMTP não configurado');
    this.transport = transport ?? createSmtpMailTransport(config);
  }

  verifyConnection(): Promise<void> {
    return verifySmtpTransport(this.transport);
  }

  send(input: AdminOutgoingEmail): Promise<AdminSentContent> {
    const content = renderAdminEmail({
      subject: input.subject,
      html: input.html,
      branding: {
        appUrl: this.config.appUrl,
        supportEmail: this.config.supportEmail,
      },
    });
    return this.transport
      .sendMail({
        from: this.config.from,
        to: input.to,
        cc: input.cc ?? undefined,
        subject: input.subject,
        text: content.text,
        html: content.html,
        attachments: input.attachments,
      })
      .then((result) => ({
        messageId: result.messageId ?? null,
        html: content.html,
        text: content.text,
      }));
  }

  async sendEmailVerification(input: {
    email: string;
    name: string;
    token: string;
  }): Promise<void> {
    const content = renderVerificationEmail({
      name: input.name,
      token: input.token,
      branding: {
        appUrl: this.config.appUrl,
        supportEmail: this.config.supportEmail,
      },
    });
    await this.transport.sendMail({
      from: this.config.from,
      to: input.email,
      replyTo: this.config.supportEmail,
      subject: content.subject,
      html: content.html,
      text: content.text,
    });
  }

  async sendPasswordChanged(input: {
    email: string;
    name: string;
  }): Promise<void> {
    const content = renderPasswordChangedEmail({
      name: input.name,
      branding: {
        appUrl: this.config.appUrl,
        supportEmail: this.config.supportEmail,
      },
    });
    await this.transport.sendMail({
      from: this.config.from,
      to: input.email,
      replyTo: this.config.supportEmail,
      subject: content.subject,
      html: content.html,
      text: content.text,
    });
  }

  async sendPasswordReset(input: {
    email: string;
    name: string;
    token: string;
  }): Promise<void> {
    const content = renderPasswordResetEmail({
      name: input.name,
      token: input.token,
      branding: {
        appUrl: this.config.appUrl,
        supportEmail: this.config.supportEmail,
      },
    });
    await this.transport.sendMail({
      from: this.config.from,
      to: input.email,
      replyTo: this.config.supportEmail,
      subject: content.subject,
      html: content.html,
      text: content.text,
    });
  }

  async sendMfaCode(input: {
    email: string;
    name: string;
    code: string;
  }): Promise<void> {
    const content = renderMfaCodeEmail({
      name: input.name,
      code: input.code,
      branding: {
        appUrl: this.config.appUrl,
        supportEmail: this.config.supportEmail,
      },
    });
    await this.transport.sendMail({
      from: this.config.from,
      to: input.email,
      replyTo: this.config.supportEmail,
      subject: content.subject,
      html: content.html,
      text: content.text,
    });
  }

  async sendSecurityAlert(input: {
    email: string;
    name: string;
    event: SecurityAlertEvent;
    device?: string;
  }): Promise<void> {
    const content = renderSecurityAlertEmail({
      name: input.name,
      event: input.event,
      device: input.device,
      branding: {
        appUrl: this.config.appUrl,
        supportEmail: this.config.supportEmail,
      },
    });
    await this.transport.sendMail({
      from: this.config.from,
      to: input.email,
      replyTo: this.config.supportEmail,
      subject: content.subject,
      html: content.html,
      text: content.text,
    });
  }

  async sendClosedBetaInvite(input: {
    email: string;
    token: string;
  }): Promise<void> {
    const content = renderClosedBetaInviteEmail({
      email: input.email,
      token: input.token,
      branding: {
        appUrl: this.config.appUrl,
        supportEmail: this.config.supportEmail,
      },
    });
    await this.transport.sendMail({
      from: this.config.from,
      to: input.email,
      replyTo: this.config.supportEmail,
      subject: content.subject,
      html: content.html,
      text: content.text,
    });
  }

  async sendTermsUpdated(input: {
    email: string;
    name: string;
    summary: string;
    version: string;
  }): Promise<void> {
    const content = renderTermsUpdatedEmail({
      name: input.name,
      summary: input.summary,
      branding: {
        appUrl: this.config.appUrl,
        supportEmail: this.config.supportEmail,
      },
    });
    await this.transport.sendMail({
      from: this.config.from,
      to: input.email,
      replyTo: this.config.supportEmail,
      subject: content.subject,
      html: content.html,
      text: content.text,
    });
  }

  async sendPaymentReminder(input: {
    email: string;
    name: string;
    planName: string;
    method: 'PIX' | 'CREDIT_CARD';
  }): Promise<void> {
    const content = renderPaymentReminderEmail({
      name: input.name,
      planName: input.planName,
      method: input.method,
      branding: {
        appUrl: this.config.appUrl,
        supportEmail: this.config.supportEmail,
      },
    });
    await this.transport.sendMail({
      from: this.config.from,
      to: input.email,
      replyTo: this.config.supportEmail,
      subject: content.subject,
      html: content.html,
      text: content.text,
    });
  }
}
