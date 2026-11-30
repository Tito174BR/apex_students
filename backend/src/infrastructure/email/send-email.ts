import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createTransport, type Transporter } from 'nodemailer';
import { Sequelize } from 'sequelize';
import {
  loadEmailConfig,
  SMTP_TIMEOUTS,
} from '../../platform/config/email-config.js';

/**
 * Envia um e-mail avulso da equipe (parceria, comunicado) e grava no histórico que o
 * painel mostra em "E-mails enviados". Roda com a credencial de migração, fora da aplicação.
 *
 *   npm run email:send -- --to a@x.com[,b@y.com] [--cc c@z.com] --file texto.md [--html corpo.html]
 *
 * O arquivo de texto começa com "Assunto: ..." na primeira linha. Com `--message-id <id>`
 * nada é enviado: só registra um e-mail que já saiu por outro caminho.
 */
export interface OutgoingEmail {
  to: string;
  cc: string | null;
  subject: string;
  text: string;
  html: string | null;
}

const EMAIL = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

function addresses(value: string | undefined, what: string): string {
  const list = (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (!list.length || !list.every((item) => EMAIL.test(item))) {
    throw new Error(`${what}: informe e-mails válidos separados por vírgula.`);
  }
  return list.join(', ');
}

export function parseArgs(
  argv: string[],
  read: (path: string) => string = (path) => readFileSync(path, 'utf8'),
): { email: OutgoingEmail; messageId: string | null } {
  const flag = (name: string) => {
    const index = argv.indexOf(`--${name}`);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const file = flag('file');
  if (!file) throw new Error('Informe o texto com --file.');
  const [first = '', ...rest] = read(file).split('\n');
  const subject = first.replace(/^Assunto:\s*/, '').trim();
  const text = rest.join('\n').trim();
  if (!first.startsWith('Assunto:') || !subject || subject.length > 200) {
    throw new Error('A primeira linha do texto deve ser "Assunto: ...".');
  }
  if (!text) throw new Error('O texto do e-mail está vazio.');
  const cc = flag('cc');
  const html = flag('html');
  return {
    email: {
      to: addresses(flag('to'), '--to'),
      cc: cc ? addresses(cc, '--cc') : null,
      subject,
      text,
      html: html ? read(html) : null,
    },
    messageId: flag('message-id') ?? null,
  };
}

/** Envia primeiro e grava depois: o histórico só tem o que de fato saiu. */
export async function sendAndRecord(
  sequelize: Pick<Sequelize, 'query' | 'transaction'>,
  transport: Pick<Transporter, 'sendMail'> | null,
  from: string,
  email: OutgoingEmail,
  alreadySentId: string | null = null,
): Promise<string | null> {
  const messageId =
    alreadySentId ??
    ((
      await transport!.sendMail({
        from,
        to: email.to,
        cc: email.cc ?? undefined,
        subject: email.subject,
        text: email.text,
        html: email.html ?? undefined,
      })
    ).messageId as string | undefined) ??
    null;
  // A tabela só aceita inclusão do papel SERVICE (RLS), como no migrate.js.
  await sequelize.transaction(async (transaction) => {
    await sequelize.query(
      "SELECT set_config('app.current_role', 'SERVICE', true)",
      { transaction },
    );
    await sequelize.query(
      `INSERT INTO platform.sent_emails (to_address, cc_address, subject, text_body, html_body, message_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      {
        bind: [
          email.to,
          email.cc,
          email.subject,
          email.text,
          email.html,
          messageId,
        ],
        transaction,
      },
    );
  });
  return messageId;
}

async function main(): Promise<void> {
  const { email, messageId } = parseArgs(process.argv.slice(2));
  const config = loadEmailConfig();
  if (!messageId && !config.smtp) throw new Error('SMTP não configurado.');
  const url = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;
  if (!url)
    throw new Error('DATABASE_MIGRATION_URL or DATABASE_URL is required');
  const smtp = config.smtp;
  const transport = smtp
    ? createTransport({
        ...SMTP_TIMEOUTS,
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        ...(smtp.user
          ? { auth: { user: smtp.user, pass: smtp.password ?? '' } }
          : {}),
      })
    : null;
  const sequelize = new Sequelize(url, { dialect: 'postgres', logging: false });
  try {
    const id = await sendAndRecord(
      sequelize,
      transport,
      config.from,
      email,
      messageId,
    );
    console.log(
      `${messageId ? 'Registrado' : 'Enviado e registrado'}: ${email.to} (${id ?? 'sem id'})`,
    );
  } finally {
    await sequelize.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // `npm run` roda dentro de backend/; o .env do projeto fica na raiz
  for (const file of ['.env', '../.env']) {
    try {
      process.loadEnvFile(file);
      break;
    } catch {
      // sem .env aqui, tenta o próximo ou usa o ambiente
    }
  }
  await main();
}
