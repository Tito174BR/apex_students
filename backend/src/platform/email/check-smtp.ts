import { loadEmailConfig } from '../config/email-config.js';
import {
  createSmtpMailTransport,
  verifySmtpTransport,
} from '../../infrastructure/email/smtp-transport.js';

const config = loadEmailConfig();
if (!config.smtp) throw new Error('SMTP não configurado');

const transport = createSmtpMailTransport(config);
await verifySmtpTransport(transport);
console.log(
  `SMTP conectado com TLS em ${config.smtp.host}:${config.smtp.port}.`,
);

const recipient = process.env.SMTP_TEST_TO?.trim();
if (recipient) {
  const info = await transport.sendMail({
    from: config.from,
    to: recipient,
    replyTo: config.supportEmail,
    subject: 'Teste SMTP — Apex Student',
    text: 'O envio SMTP transacional do Apex Student está funcionando.',
    html: '<p>O envio SMTP transacional do <strong>Apex Student</strong> está funcionando.</p>',
  });
  console.log(`E-mail de teste aceito pelo relay: ${info.messageId}.`);
} else {
  console.log(
    'Conexão validada sem envio; defina SMTP_TEST_TO para enviar um teste real.',
  );
}

transport.close();
