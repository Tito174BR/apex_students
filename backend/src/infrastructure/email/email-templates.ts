import sanitizeHtml from 'sanitize-html';
// Textos e layout dos e-mails transacionais. Funções puras: recebem os dados e
// devolvem assunto, HTML e texto simples. O envio fica nos adaptadores SMTP.

import type { SecurityAlertEvent } from '../../core/ports/account-notifier.js';
import { CLOSED_BETA_PLAN } from '../../core/subscription/closed-beta.js';
import { PLAN_CATALOG } from '../../core/subscription/plan-catalog.js';

const CLOSED_BETA_PLAN_NAME = PLAN_CATALOG[CLOSED_BETA_PLAN].name;

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

export interface EmailBranding {
  /** Endereço público do app, sem barra no fim (ex.: https://app.sistemasapex.com.br). */
  appUrl: string;
  supportEmail: string;
}

export const DEFAULT_SUPPORT_EMAIL = 'suporte@sistemasapex.com.br';

// Paleta do tema padrão do front (frontend/src/assets/main.css). Cada gradiente
// tem bgcolor sólido de reserva: Outlook e alguns apps ignoram background-image.
const C = {
  page: '#f4f8ff',
  surface: '#ffffff',
  surface2: '#eaf3ff',
  border: '#dbe6f7',
  text: '#0b1730',
  muted: '#4f6382',
  accent: '#2563eb',
  link: '#0284c7',
  detail: '#059669',
  header: '#0b1222',
  brandFrom: '#2563eb',
  brandTo: '#22d3ee',
};
const FONT =
  "Inter, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MONO = "'JetBrains Mono', Consolas, Menlo, monospace";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || 'estudante';
}

const P = `margin:0 0 16px;font-family:${FONT};font-size:16px;line-height:1.65;color:${C.text};`;
const SMALL = `margin:0;font-family:${FONT};font-size:13px;line-height:1.6;color:${C.muted};`;

/** Parágrafos a partir de texto livre (já escapado aqui). */
function paragraphs(text: string): string {
  return text
    .trim()
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p class="em-text" style="${P}">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`,
    )
    .join('');
}

function layout(input: {
  branding: EmailBranding;
  preheader: string;
  eyebrow: string;
  title: string;
  bodyHtml: string;
  highlights?: { title: string; text: string }[];
  button?: { label: string; url: string };
  afterButtonHtml?: string;
  /** Por que a pessoa recebeu este e-mail (rodapé). */
  reason: string;
}): string {
  const { branding } = input;
  // Anexo embutido pelo transporte SMTP (smtp-transport.ts): não depende de o app estar público.
  const logo = 'cid:apex-logo';
  const support = escapeHtml(branding.supportEmail);
  const year = new Date().getFullYear();

  const highlights = input.highlights?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="em-soft" bgcolor="${C.surface2}" style="background:${C.surface2};border-radius:14px;margin:8px 0 4px;">
        <tr><td style="padding:8px 20px;">
        ${input.highlights
          .map(
            (
              h,
            ) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td width="34" valign="top" style="padding:14px 0;">
              <div style="width:22px;height:22px;border-radius:11px;background:${C.detail};color:#ffffff;font-family:${FONT};font-size:13px;font-weight:700;line-height:22px;text-align:center;">&#10003;</div>
            </td>
            <td valign="top" style="padding:14px 0;">
              <p class="em-text" style="margin:0;font-family:${FONT};font-size:15px;line-height:1.4;font-weight:700;color:${C.text};">${escapeHtml(h.title)}</p>
              <p class="em-muted" style="margin:3px 0 0;font-family:${FONT};font-size:14px;line-height:1.55;color:${C.muted};">${escapeHtml(h.text)}</p>
            </td></tr></table>`,
          )
          .join('')}
        </td></tr>
      </table>`
    : '';

  const button = input.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 4px;">
        <tr><td align="center" bgcolor="${C.accent}" style="border-radius:12px;background:${C.accent};background-image:linear-gradient(135deg,${C.brandFrom},#0891b2);box-shadow:0 8px 20px rgba(37,99,235,0.28);">
          <a href="${escapeHtml(input.button.url)}" target="_blank"
             style="display:inline-block;padding:16px 34px;font-family:${FONT};font-size:16px;font-weight:700;letter-spacing:0.01em;color:#ffffff;text-decoration:none;border-radius:12px;">
            ${escapeHtml(input.button.label)} &rarr;
          </a>
        </td></tr>
      </table>`
    : '';

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(input.title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>
  body { margin:0; padding:0; -webkit-text-size-adjust:100%; }
  a { text-decoration:none; }
  @media (max-width: 620px) {
    .em-pad { padding-left:24px !important; padding-right:24px !important; }
    .em-h1 { font-size:24px !important; }
  }
  @media (prefers-color-scheme: dark) {
    .em-page { background:#0b1222 !important; }
    .em-card { background:#111a2e !important; border-color:#1e2c47 !important; }
    .em-soft { background:#16223a !important; }
    .em-text, .em-h1 { color:#e6edf7 !important; }
    .em-muted { color:#94a3b8 !important; }
    .em-divider { border-color:#1e2c47 !important; }
  }
</style>
</head>
<body class="em-page" style="margin:0;padding:0;background:${C.page};" bgcolor="${C.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(input.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="em-page" bgcolor="${C.page}" style="background:${C.page};">
  <tr><td align="center" style="padding:40px 12px;">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" class="em-card" bgcolor="${C.surface}" style="width:100%;max-width:600px;background:${C.surface};border:1px solid ${C.border};border-radius:20px;overflow:hidden;box-shadow:0 18px 48px rgba(11,23,48,0.08);">
      <tr><td bgcolor="${C.header}" class="em-pad" style="background:${C.header};background-image:linear-gradient(135deg,#0b1222 0%,#111a2e 55%,#16223a 100%);padding:30px 40px;">
        <img src="${logo}" alt="Apex Student" width="168" style="display:block;border:0;outline:none;height:auto;width:168px;">
      </td></tr>
      <tr><td height="4" bgcolor="${C.brandFrom}" style="height:4px;line-height:4px;font-size:0;background:${C.brandFrom};background-image:linear-gradient(90deg,${C.brandFrom},${C.brandTo});">&nbsp;</td></tr>
      <tr><td class="em-pad" style="padding:40px 40px 36px;font-family:${FONT};color:${C.text};">
        <p style="margin:0 0 12px;font-family:${FONT};font-size:12px;line-height:1;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:${C.accent};">${escapeHtml(input.eyebrow)}</p>
        <h1 class="em-h1" style="margin:0 0 20px;font-family:${FONT};font-size:28px;line-height:1.22;font-weight:800;letter-spacing:-0.025em;color:${C.text};">${escapeHtml(input.title)}</h1>
        ${input.bodyHtml}
        ${highlights}
        ${button}
        ${input.afterButtonHtml ?? ''}
      </td></tr>
      <tr><td class="em-pad" style="padding:0 40px;"><div class="em-divider" style="border-top:1px solid ${C.border};font-size:0;line-height:0;">&nbsp;</div></td></tr>
      <tr><td class="em-pad" style="padding:22px 40px 30px;">
        <p class="em-muted" style="${SMALL}">Ficou com dúvida? Fale com a gente em <a href="mailto:${support}" style="color:${C.link};font-weight:600;text-decoration:none;">${support}</a>.</p>
      </td></tr>
    </table>
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
      <tr><td align="center" style="padding:24px 24px 0;font-family:${FONT};font-size:12px;line-height:1.7;color:${C.muted};" class="em-muted">
        ${escapeHtml(input.reason)}<br>
        <strong style="color:${C.text};" class="em-text">Apex Student</strong> &middot; Estude do jeito que funciona. &middot; &copy; ${year}
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

/** Lista de permissão: o HTML do painel nunca leva script, iframe, formulário, estilo nem `javascript:`. */
const ADMIN_HTML = {
  allowedTags: [
    'p',
    'br',
    'hr',
    'div',
    'span',
    'strong',
    'b',
    'em',
    'i',
    'u',
    'a',
    'ul',
    'ol',
    'li',
    'h1',
    'h2',
    'h3',
    'h4',
    'blockquote',
    'img',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
  ],
  allowedAttributes: {
    a: ['href'],
    img: ['src', 'alt', 'width', 'height'],
    th: ['colspan', 'rowspan'],
    td: ['colspan', 'rowspan'],
  },
  allowedSchemes: ['https', 'mailto'],
  allowedSchemesByTag: { img: ['https'] },
  allowProtocolRelative: false,
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', {
      rel: 'noopener noreferrer',
      target: '_blank',
    }),
  },
} satisfies sanitizeHtml.IOptions;

export function renderAdminEmail(input: {
  subject: string;
  html: string;
  branding: EmailBranding;
}): EmailContent {
  const html = sanitizeHtml(input.html, ADMIN_HTML).trim();
  // Fim de bloco vira espaço, senão "</h2><p>" juntaria as palavras no texto simples.
  const text = sanitizeHtml(
    html.replace(/<\/(?:p|div|h[1-4]|li|tr|blockquote)>|<br\s*\/?>/gi, ' '),
    {
      allowedTags: [],
      allowedAttributes: {},
    },
  )
    .replace(/\s+/g, ' ')
    .trim();
  return {
    subject: input.subject,
    html: layout({
      branding: input.branding,
      preheader: input.subject,
      eyebrow: 'Apex Student',
      title: input.subject,
      bodyHtml: html,
      reason: 'Você recebeu este e-mail da equipe Apex Student.',
    }),
    text,
  };
}

/** Confirmação de e-mail (token válido por 24 horas, ver AuthService.register). */
export function renderVerificationEmail(input: {
  name: string;
  token: string;
  branding: EmailBranding;
}): EmailContent {
  const name = firstName(input.name);
  const url = `${input.branding.appUrl}/verificar-email?token=${encodeURIComponent(input.token)}`;
  const subject = 'Confirme seu e-mail no Apex Student';
  const html = layout({
    branding: input.branding,
    preheader: 'Falta só um passo para liberar o tutor de IA e a comunidade.',
    eyebrow: 'Confirmação de e-mail',
    title: `Olá, ${name}! Vamos ativar sua conta`,
    bodyHtml: `
        <p class="em-text" style="${P}">Que bom ter você no <strong>Apex Student</strong>. Falta só confirmar que este e-mail é seu, e é um clique.</p>`,
    highlights: [
      {
        title: 'Tutor de IA liberado',
        text: 'Tire dúvidas e revise no seu ritmo, com explicações sob medida.',
      },
      {
        title: 'Comunidade de estudos',
        text: 'Grupos, conquistas e gente estudando o mesmo que você.',
      },
      {
        title: 'Conta protegida',
        text: 'Avisos de revisão e recuperação de acesso quando precisar.',
      },
    ],
    button: { label: 'Confirmar meu e-mail', url },
    afterButtonHtml: `
        <p class="em-muted" style="${SMALL}margin-top:20px;">O link vale por <strong class="em-text" style="color:${C.text};">24 horas</strong>. Se o botão não abrir, copie e cole este endereço no navegador:</p>
        <p style="margin:8px 0 0;font-family:${MONO};font-size:12px;line-height:1.5;color:${C.link};word-break:break-all;">${escapeHtml(url)}</p>`,
    reason:
      'Você recebeu este e-mail porque alguém criou uma conta no Apex Student com este endereço. Se não foi você, ignore: nada será ativado.',
  });
  const text = [
    `Olá, ${name}!`,
    '',
    'Que bom ter você no Apex Student! Falta só um passo: confirmar que este e-mail é seu.',
    'Com o e-mail confirmado, você libera o tutor de IA e a comunidade de estudos.',
    '',
    `Confirmar meu e-mail: ${url}`,
    '',
    'O link vale por 24 horas.',
    '',
    `Precisa de ajuda? Escreva para ${input.branding.supportEmail}.`,
    'Se não foi você quem criou a conta, ignore esta mensagem: nada será ativado.',
    '',
    'Apex Student · Estude do jeito que funciona.',
  ].join('\n');
  return { subject, html, text };
}

/** Link de recuperação de senha (BR-AUTH-010); vale 1 hora. */
export function renderPasswordResetEmail(input: {
  name: string;
  token: string;
  branding: EmailBranding;
}): EmailContent {
  const name = firstName(input.name);
  const url = `${input.branding.appUrl}/redefinir-senha?token=${encodeURIComponent(input.token)}`;
  const subject = 'Redefina sua senha no Apex Student';
  const html = layout({
    branding: input.branding,
    preheader: 'Use o link para criar uma nova senha. Ele vale por 1 hora.',
    eyebrow: 'Recuperação de senha',
    title: `Olá, ${name}! Vamos criar uma nova senha`,
    bodyHtml: `
        <p class="em-text" style="${P}">Recebemos um pedido para redefinir a senha da sua conta no <strong>Apex Student</strong>.</p>`,
    button: { label: 'Criar nova senha', url },
    afterButtonHtml: `
        <p class="em-muted" style="${SMALL}margin-top:20px;">O link vale por <strong class="em-text" style="color:${C.text};">1 hora</strong> e só pode ser usado uma vez. Se o botão não abrir, copie e cole este endereço no navegador:</p>
        <p style="margin:8px 0 0;font-family:${MONO};font-size:12px;line-height:1.5;color:${C.link};word-break:break-all;">${escapeHtml(url)}</p>`,
    reason:
      'Você recebeu este e-mail porque alguém pediu a recuperação de senha desta conta. Se não foi você, ignore: sua senha continua a mesma.',
  });
  const text = [
    `Olá, ${name}!`,
    '',
    'Recebemos um pedido para redefinir a senha da sua conta no Apex Student.',
    '',
    `Criar nova senha: ${url}`,
    '',
    'O link vale por 1 hora e só pode ser usado uma vez.',
    '',
    `Precisa de ajuda? Escreva para ${input.branding.supportEmail}.`,
    'Se não foi você quem pediu, ignore esta mensagem: sua senha continua a mesma.',
    '',
    'Apex Student · Estude do jeito que funciona.',
  ].join('\n');
  return { subject, html, text };
}

/** Aviso de que a senha foi trocada (BR-AUTH-010). */
export function renderPasswordChangedEmail(input: {
  name: string;
  branding: EmailBranding;
}): EmailContent {
  const name = firstName(input.name);
  const support = input.branding.supportEmail;
  const subject = 'Sua senha do Apex Student foi alterada';
  const html = layout({
    branding: input.branding,
    preheader: 'Sua senha foi alterada e você saiu de todos os dispositivos.',
    eyebrow: 'Segurança da conta',
    title: `Olá, ${name}! Sua senha foi alterada`,
    bodyHtml: `
        <p class="em-text" style="${P}">A senha da sua conta no <strong>Apex Student</strong> acabou de ser alterada e você saiu de todos os dispositivos.</p>
        <p class="em-text" style="${P}">Se foi você, não precisa fazer nada. Se não foi, escreva já para <strong>${escapeHtml(support)}</strong>.</p>`,
    reason:
      'Você recebeu este e-mail porque a senha desta conta foi alterada por um link de recuperação.',
  });
  const text = [
    `Olá, ${name}!`,
    '',
    'A senha da sua conta no Apex Student acabou de ser alterada e você saiu de todos os dispositivos.',
    `Se foi você, não precisa fazer nada. Se não foi, escreva já para ${support}.`,
    '',
    'Apex Student · Estude do jeito que funciona.',
  ].join('\n');
  return { subject, html, text };
}

/** Código do segundo fator por e-mail (ADR-013). */
export function renderMfaCodeEmail(input: {
  name: string;
  code: string;
  branding: EmailBranding;
}): EmailContent {
  const name = firstName(input.name);
  const subject = `${input.code} é seu código de acesso ao Apex Student`;
  const html = layout({
    branding: input.branding,
    preheader: 'Use o código para terminar de entrar. Ele vale por 5 minutos.',
    eyebrow: 'Verificação em duas etapas',
    title: `Olá, ${name}! Seu código de acesso`,
    bodyHtml: `
        <p class="em-text" style="${P}">Digite este código para terminar de entrar no <strong>Apex Student</strong>:</p>
        <p style="margin:16px 0;font-family:${MONO};font-size:28px;letter-spacing:6px;color:${C.text};">${escapeHtml(input.code)}</p>
        <p class="em-muted" style="${SMALL}">Ele vale por 5 minutos e só pode ser usado uma vez. Nunca passe este código para ninguém.</p>`,
    reason:
      'Você recebeu este e-mail porque alguém acertou a senha desta conta e pediu o código. Se não foi você, troque a senha agora.',
  });
  const text = [
    `Olá, ${name}!`,
    '',
    `Seu código de acesso ao Apex Student: ${input.code}`,
    'Ele vale por 5 minutos e só pode ser usado uma vez. Nunca passe este código para ninguém.',
    '',
    'Se não foi você, troque a senha agora.',
    '',
    'Apex Student · Estude do jeito que funciona.',
  ].join('\n');
  return { subject, html, text };
}

const SECURITY_ALERT_COPY: Record<
  SecurityAlertEvent,
  { subject: string; title: string; body: string }
> = {
  NEW_LOGIN: {
    subject: 'Novo acesso à sua conta do Apex Student',
    title: 'Entraram na sua conta por um aparelho novo',
    body: 'Houve um acesso à sua conta por um navegador ou aparelho que ainda não tínhamos visto.',
  },
  FACTOR_ADDED: {
    subject: 'Nova forma de verificação na sua conta do Apex Student',
    title: 'Uma verificação em duas etapas foi cadastrada',
    body: 'Uma passkey ou um app autenticador foi cadastrado na sua conta.',
  },
  FACTOR_REMOVED: {
    subject: 'Forma de verificação removida da sua conta do Apex Student',
    title: 'Uma verificação em duas etapas foi removida',
    body: 'Uma passkey ou um app autenticador foi removido da sua conta.',
  },
  ACCOUNT_LOCKED: {
    subject: 'Sua conta do Apex Student foi bloqueada por 15 minutos',
    title: 'Muitas tentativas erradas de entrar',
    body: 'Houve muitas tentativas erradas de entrar na sua conta. Por segurança, o acesso ficou bloqueado por 15 minutos.',
  },
  RECOVERY_CODE_USED: {
    subject: 'Um código de recuperação do Apex Student foi usado',
    title: 'Um código de recuperação foi usado',
    body: 'Alguém entrou na sua conta usando um dos seus códigos de recuperação. Cada código só vale uma vez.',
  },
  SESSIONS_REVOKED: {
    subject: 'Você saiu dos outros aparelhos no Apex Student',
    title: 'As outras sessões foram encerradas',
    body: 'As sessões da sua conta em outros aparelhos foram encerradas.',
  },
  MFA_RESET: {
    subject: 'A verificação em duas etapas da sua conta foi redefinida',
    title: 'Sua verificação em duas etapas foi redefinida',
    body: 'A equipe do Apex Student removeu as formas de verificação da sua conta a seu pedido. Cadastre uma nova assim que entrar.',
  },
};

/** Alerta de segurança da conta (ADR-013, BR-AUTH-015). */
export function renderSecurityAlertEmail(input: {
  name: string;
  event: SecurityAlertEvent;
  device?: string;
  branding: EmailBranding;
}): EmailContent {
  const name = firstName(input.name);
  const support = input.branding.supportEmail;
  const copy = SECURITY_ALERT_COPY[input.event];
  const device = input.device?.slice(0, 120);
  const html = layout({
    branding: input.branding,
    preheader: copy.body,
    eyebrow: 'Segurança da conta',
    title: `Olá, ${name}! ${copy.title}`,
    bodyHtml: `
        <p class="em-text" style="${P}">${escapeHtml(copy.body)}</p>${
          device
            ? `
        <p class="em-muted" style="${SMALL}">Aparelho: ${escapeHtml(device)}</p>`
            : ''
        }
        <p class="em-text" style="${P}">Se foi você, não precisa fazer nada. Se não foi, troque a senha e escreva já para <strong>${escapeHtml(support)}</strong>.</p>`,
    reason:
      'Você recebeu este e-mail porque houve uma mudança de segurança nesta conta.',
  });
  const text = [
    `Olá, ${name}!`,
    '',
    copy.body,
    ...(device ? [`Aparelho: ${device}`] : []),
    `Se foi você, não precisa fazer nada. Se não foi, troque a senha e escreva já para ${support}.`,
    '',
    'Apex Student · Estude do jeito que funciona.',
  ].join('\n');
  return { subject: copy.subject, html, text };
}

/** Resposta da equipe a um ticket de suporte (ver SmtpSupportMailer). */
export function renderSupportReplyEmail(input: {
  name: string;
  subject: string;
  body: string;
  ticketId: string;
  branding: EmailBranding;
}): EmailContent {
  const protocol = input.ticketId.slice(0, 8).toUpperCase();
  const name = input.name.trim() || 'estudante';
  const html = layout({
    branding: input.branding,
    preheader: `Respondemos seu chamado ${protocol}.`,
    eyebrow: `Suporte · Protocolo ${protocol}`,
    title: `Olá, ${name}!`,
    bodyHtml: `${paragraphs(input.body)}
        <p class="em-text" style="${P}margin-bottom:0;">— Equipe Apex Student</p>`,
    afterButtonHtml: `
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="em-soft" bgcolor="${C.surface2}" style="background:${C.surface2};border-radius:12px;margin-top:24px;">
          <tr><td style="padding:14px 18px;">
            <p class="em-muted" style="${SMALL}">Para continuar a conversa, é só <strong class="em-text" style="color:${C.text};">responder este e-mail</strong>. Seu protocolo é <span style="font-family:${MONO};font-weight:700;color:${C.accent};">${protocol}</span>.</p>
          </td></tr>
        </table>`,
    reason: `Você recebeu este e-mail porque abriu um chamado no suporte do Apex Student sobre "${input.subject}".`,
  });
  const text = `Olá, ${name}!\n\n${input.body}\n\n—\nEquipe Apex Student\nPara continuar, responda este e-mail. Protocolo ${protocol}.`;
  return { subject: `Re: ${input.subject} [${protocol}]`, html, text };
}

/** Convite para o closed beta, enviado pelo painel (BR-BETA-002). */
export function renderClosedBetaInviteEmail(input: {
  email: string;
  token: string;
  branding: EmailBranding;
}): EmailContent {
  const url = `${input.branding.appUrl}/`;
  // Fragmento (#), não query: o navegador não manda token nem e-mail ao servidor ou ao log de acesso.
  const signup = `${input.branding.appUrl}/beta#convite=${encodeURIComponent(input.token)}&email=${encodeURIComponent(input.email)}`;
  const subject = 'Você foi convidado para o closed beta do Apex Student';
  const html = layout({
    branding: input.branding,
    preheader:
      'Um grupo pequeno, que testa antes e ajuda a decidir o que vem depois.',
    eyebrow: 'Closed beta',
    title: 'Queremos você no grupo que testa antes',
    bodyHtml: `
        <p class="em-text" style="${P}">Você foi convidado para o <strong>closed beta do Apex Student</strong>: um grupo pequeno que recebe as novidades primeiro e conversa direto com a equipe sobre o que funciona e o que não funciona.</p>
        <p class="em-text" style="${P}">Para participar, faça o pré-cadastro com <strong>${escapeHtml(input.email)}</strong> e confirme o endereço. Se já tem conta com esse e-mail, é só entrar.</p>`,
    highlights: [
      {
        title: `Plano ${CLOSED_BETA_PLAN_NAME} liberado`,
        text: 'Enquanto o closed beta durar, sem cartão e sem compromisso.',
      },
      {
        title: 'Novidades antes de todo mundo',
        text: 'Você testa as atualizações primeiro e com mais intensidade.',
      },
      {
        title: 'Sua opinião muda o produto',
        text: 'Feedback pelo app é lido pela equipe, um por um.',
      },
    ],
    button: { label: 'Fazer meu pré-cadastro', url: signup },
    afterButtonHtml: `
        <p class="em-muted" style="${SMALL}margin-top:20px;">Já tem conta com este e-mail? Entre em <a href="${escapeHtml(url)}" style="color:${C.link};font-weight:600;text-decoration:none;">${escapeHtml(url)}</a>. O closed beta não tem data para acabar: avisaremos quando for encerrado.</p>`,
    reason:
      'Você recebeu este e-mail porque a equipe do Apex Student convidou este endereço para o closed beta. Se não quiser participar, é só ignorar.',
  });
  const text = [
    'Olá!',
    '',
    'Você foi convidado para o closed beta do Apex Student: um grupo pequeno que recebe as novidades primeiro e conversa direto com a equipe.',
    '',
    `Para participar, faça o pré-cadastro com ${input.email} e confirme o endereço: ${signup}`,
    `Já tem conta com este e-mail? É só entrar: ${url}`,
    '',
    `Enquanto o closed beta durar, você tem o plano ${CLOSED_BETA_PLAN_NAME} liberado. Não há data para acabar: avisaremos quando for encerrado.`,
    '',
    `Precisa de ajuda? Escreva para ${input.branding.supportEmail}.`,
    '',
    'Apex Student · Estude do jeito que funciona.',
  ].join('\n');
  return { subject, html, text };
}

/** Lembrete de cobrança pendente, a cada 4 dias até 5 avisos (BR-SUBSCRIPTION-010). */
export function renderPaymentReminderEmail(input: {
  name: string;
  planName: string;
  method: 'PIX' | 'CREDIT_CARD';
  branding: EmailBranding;
}): EmailContent {
  const name = firstName(input.name);
  const url = `${input.branding.appUrl}/planos`;
  const how =
    input.method === 'PIX'
      ? 'O QR Code do PIX está na página de planos do app.'
      : 'Pelo app você volta à página segura de pagamento com cartão.';
  const subject = `Seu pagamento do plano ${input.planName} está pendente`;
  const html = layout({
    branding: input.branding,
    preheader: `Falta concluir o pagamento para liberar o plano ${input.planName}.`,
    eyebrow: 'Pagamento pendente',
    title: `Olá, ${name}! Seu plano ${input.planName} está esperando`,
    bodyHtml: `
        <p class="em-text" style="${P}">Ainda não recebemos a confirmação do pagamento da sua assinatura do plano <strong>${escapeHtml(input.planName)}</strong>. ${escapeHtml(how)}</p>
        <p class="em-text" style="${P}">O plano é liberado assim que a instituição de pagamento confirmar. Se você já pagou, pode ignorar este aviso.</p>`,
    button: { label: 'Concluir pagamento', url },
    afterButtonHtml: `
        <p class="em-muted" style="${SMALL}margin-top:20px;">Por segurança, nunca pedimos dados do cartão por e-mail. Se não quiser mais a assinatura, cancele em Planos no app.</p>`,
    reason:
      'Você recebeu este e-mail porque há uma assinatura sua no Apex Student aguardando pagamento.',
  });
  const text = [
    `Olá, ${name}!`,
    '',
    `Ainda não recebemos a confirmação do pagamento do plano ${input.planName}. ${how}`,
    'O plano é liberado assim que a instituição de pagamento confirmar. Se você já pagou, ignore este aviso.',
    '',
    `Concluir pagamento: ${url}`,
    '',
    'Nunca pedimos dados do cartão por e-mail. Para desistir da assinatura, cancele em Planos no app.',
    `Precisa de ajuda? Escreva para ${input.branding.supportEmail}.`,
    '',
    'Apex Student · Estude do jeito que funciona.',
  ].join('\n');
  return { subject, html, text };
}

/** Aviso de nova versão dos Termos de Uso (BR-TERMS-001); `summary` é o que mudou, escrito pela equipe. */
export function renderTermsUpdatedEmail(input: {
  name: string;
  summary: string;
  branding: EmailBranding;
}): EmailContent {
  const name = firstName(input.name);
  const url = `${input.branding.appUrl}/`;
  const subject = 'Atualizamos os Termos de Uso do Apex Student';
  const html = layout({
    branding: input.branding,
    preheader: 'Veja o que mudou e confirme que está de acordo.',
    eyebrow: 'Termos de Uso',
    title: `Olá, ${name}! Os Termos de Uso mudaram`,
    bodyHtml: `
        <p class="em-text" style="${P}">Atualizamos os <strong>Termos de Uso</strong> do Apex Student. O que mudou:</p>
        <p class="em-text" style="${P}">${escapeHtml(input.summary)}</p>
        <p class="em-text" style="${P}">Ao entrar no app você lê o texto completo e confirma que está de acordo. Se não concordar com a nova versão, escreva para a gente.</p>`,
    button: { label: 'Ler os termos no app', url },
    reason:
      'Você recebeu este e-mail porque tem uma conta no Apex Student e os Termos de Uso foram atualizados.',
  });
  const text = [
    `Olá, ${name}!`,
    '',
    'Atualizamos os Termos de Uso do Apex Student. O que mudou:',
    input.summary,
    '',
    `Ao entrar no app você lê o texto completo e confirma que está de acordo: ${url}`,
    `Se não concordar com a nova versão, escreva para ${input.branding.supportEmail}.`,
    '',
    'Apex Student · Estude do jeito que funciona.',
  ].join('\n');
  return { subject, html, text };
}
