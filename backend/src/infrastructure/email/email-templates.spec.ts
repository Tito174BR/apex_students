import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SUPPORT_EMAIL,
  escapeHtml,
  renderAdminEmail,
  renderClosedBetaInviteEmail,
  renderSupportReplyEmail,
  renderPasswordChangedEmail,
  renderPasswordResetEmail,
  renderVerificationEmail,
} from './email-templates.js';

const branding = {
  appUrl: 'https://app.sistemasapex.com.br',
  supportEmail: DEFAULT_SUPPORT_EMAIL,
};

describe('renderPasswordChangedEmail', () => {
  it('avisa da troca e manda escrever ao suporte se não foi a pessoa', () => {
    const email = renderPasswordChangedEmail({ name: 'Maria Souza', branding });
    expect(email.subject).toBe('Sua senha do Apex Student foi alterada');
    expect(email.html).toContain('Olá, Maria!');
    expect(email.text).toContain('suporte@sistemasapex.com.br');
  });
});

describe('renderPasswordResetEmail', () => {
  it('leva ao /redefinir-senha com o token codificado e avisa a validade de 1 hora', () => {
    const email = renderPasswordResetEmail({
      name: 'Maria <b>Souza',
      token: 'a b/c',
      branding,
    });
    const link =
      'https://app.sistemasapex.com.br/redefinir-senha?token=a%20b%2Fc';
    expect(email.subject).toBe('Redefina sua senha no Apex Student');
    expect(email.html).toContain(`href="${link}"`);
    expect(email.html).toContain('1 hora');
    expect(email.html).not.toContain('<b>');
    expect(email.text).toContain(link);
  });
});

describe('renderVerificationEmail', () => {
  it('monta assunto, link com o token, validade e contato de suporte em português', () => {
    const email = renderVerificationEmail({
      name: 'Maria Souza',
      token: 'abc123',
      branding,
    });
    const link = 'https://app.sistemasapex.com.br/verificar-email?token=abc123';
    expect(email.subject).toBe('Confirme seu e-mail no Apex Student');
    expect(email.html).toContain(`href="${link}"`);
    expect(email.html).toContain('Olá, Maria!');
    expect(email.html).toContain('24 horas');
    expect(email.html).toContain('suporte@sistemasapex.com.br');
    expect(email.html).toContain('src="cid:apex-logo"');
    expect(email.text).toContain(link);
    expect(email.text).toContain('suporte@sistemasapex.com.br');
  });

  it('escapa o nome e codifica o token para não injetar HTML nem quebrar o link', () => {
    const email = renderVerificationEmail({
      name: '<script>alert(1)</script> Ana',
      token: 'a b&c=d',
      branding,
    });
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('token=a%20b%26c%3Dd');
  });

  it('usa um nome padrão quando o nome vem vazio', () => {
    const email = renderVerificationEmail({
      name: '   ',
      token: 't',
      branding,
    });
    expect(email.html).toContain('Olá, estudante!');
  });
});

describe('renderSupportReplyEmail', () => {
  it('monta protocolo, parágrafos e escapa nome, corpo e assunto do chamado', () => {
    const email = renderSupportReplyEmail({
      name: 'Ana',
      subject: '<img src=x>',
      body: 'Oi <b>x</b>\n\nSegundo',
      ticketId: 'abcdef12-0000',
      branding,
    });
    expect(email.subject).toBe('Re: <img src=x> [ABCDEF12]');
    expect(email.html).toContain('Protocolo ABCDEF12');
    expect(email.html).toContain('Segundo</p>');
    expect(email.html).not.toContain('<b>x</b>');
    expect(email.html).not.toContain('<img src=x>');
    expect(email.text).toContain('Protocolo ABCDEF12');
  });
});

describe('escapeHtml', () => {
  it('escapa os caracteres especiais', () => {
    expect(escapeHtml(`<a href="x">&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;',
    );
  });
});

describe('renderClosedBetaInviteEmail', () => {
  it('convida com o e-mail certo, link do pré-cadastro e de entrada, escapando o endereço', () => {
    const email = renderClosedBetaInviteEmail({
      email: 'a<b>@exemplo.com',
      token: 'tok-_1',
      branding,
    });
    expect(email.subject).toContain('closed beta');
    expect(email.html).toContain('a&lt;b&gt;@exemplo.com');
    expect(email.html).not.toContain('a<b>@');
    // Token e e-mail vão no fragmento, codificados: não chegam ao servidor nem ao log de acesso.
    const signup =
      'https://app.sistemasapex.com.br/beta#convite=tok-_1&email=a%3Cb%3E%40exemplo.com';
    expect(email.text).toContain(signup);
    expect(email.html).toContain(`href="${signup.replace('&', '&amp;')}"`);
    expect(email.text).toContain('https://app.sistemasapex.com.br/\n');
    // O plano citado vem do plano do closed beta, não de texto fixo.
    expect(email.html).toContain('Plano Pro liberado');
    expect(email.text).toContain('plano Pro liberado');
    expect(email.html).not.toContain('Apex liberado');
  });
});

describe('renderAdminEmail', () => {
  const render = (html: string) =>
    renderAdminEmail({ subject: 'Aviso', html, branding });

  it('mantém o texto e a formatação permitida', () => {
    const email = render(
      '<h2>Olá</h2><p>Veja <a href="https://apex.com/x">aqui</a></p>',
    );
    expect(email.html).toContain('<h2>Olá</h2>');
    expect(email.html).toContain('href="https://apex.com/x"');
    expect(email.text).toBe('Olá Veja aqui');
  });

  it.each([
    [
      'atributo de evento sem aspas',
      '<img src="https://a.com/x.png" onerror=alert(1)>',
      'onerror',
    ],
    ['atributo de evento com aspas', '<p onclick="alert(1)">x</p>', 'onclick'],
    ['script', '<script>alert(1)</script><p>ok</p>', 'alert(1)'],
    ['iframe', '<iframe src="https://evil.test"></iframe>', 'iframe'],
    [
      'formulário',
      '<form action="https://evil.test"><input name=a></form>',
      '<form',
    ],
    ['estilo embutido', '<p style="position:fixed">x</p>', 'position:fixed'],
  ])('remove %s', (_name, html, forbidden) => {
    expect(render(html).html).not.toContain(forbidden);
  });

  it.each([
    ['javascript:', '<a href="javascript:alert(1)">x</a>'],
    ['data:', '<img src="data:text/html;base64,AAAA">'],
    ['http sem criptografia na imagem', '<img src="http://a.com/x.png">'],
  ])('não deixa passar link %s', (_name, html) => {
    const out = render(html).html;
    expect(out).not.toContain('javascript:');
    expect(out).not.toContain('data:text');
    expect(out).not.toContain('src="http://');
  });
});
