import { describe, expect, it } from 'vitest';
import { loadEmailConfig } from './email-config.js';

describe('loadEmailConfig', () => {
  it('sem SMTP_HOST o envio fica desligado e usa os padrões do Apex', () => {
    const config = loadEmailConfig({});
    expect(config.smtp).toBeNull();
    expect(config.supportEmail).toBe('suporte@sistemasapex.com.br');
    expect(config.from).toBe('Apex Student <suporte@sistemasapex.com.br>');
    expect(config.appUrl).toBe('http://localhost:5173');
  });

  it('lê o SMTP, normaliza a URL pública e aceita remetente próprio', () => {
    const config = loadEmailConfig({
      SMTP_HOST: ' smtp.exemplo.com ',
      SMTP_PORT: '465',
      SMTP_SECURE: 'true',
      SMTP_USER: 'u',
      SMTP_PASSWORD: 'p',
      EMAIL_FROM: 'Apex <nao-responda@sistemasapex.com.br>',
      APP_PUBLIC_URL: 'https://app.sistemasapex.com.br///',
    });
    expect(config.smtp).toEqual({
      host: 'smtp.exemplo.com',
      port: 465,
      secure: true,
      requireTls: false,
      verifyOnStart: false,
      connectionTimeoutMs: 10_000,
      socketTimeoutMs: 30_000,
      user: 'u',
      password: 'p',
    });
    expect(config.from).toBe('Apex <nao-responda@sistemasapex.com.br>');
    expect(config.appUrl).toBe('https://app.sistemasapex.com.br');
  });

  it('porta inválida cai em 587', () => {
    expect(loadEmailConfig({ SMTP_HOST: 'h', SMTP_PORT: 'x' }).smtp?.port).toBe(
      587,
    );
  });

  it('configura Sender com STARTTLS e valida credenciais e portas', () => {
    const config = loadEmailConfig({
      SMTP_PROVIDER: 'sender',
      SMTP_USER: 'APEX_user',
      SMTP_PASSWORD: 'secret',
      APP_ENV: 'production',
    });
    expect(config.smtp).toEqual({
      host: 'smtp.sender.net',
      port: 587,
      secure: false,
      requireTls: true,
      verifyOnStart: true,
      connectionTimeoutMs: 10_000,
      socketTimeoutMs: 30_000,
      user: 'APEX_user',
      password: 'secret',
    });
    expect(() => loadEmailConfig({ SMTP_PROVIDER: 'sender' })).toThrow(
      'Sender SMTP exige',
    );
    expect(() =>
      loadEmailConfig({
        SMTP_PROVIDER: 'sender',
        SMTP_USER: 'u',
        SMTP_PASSWORD: 'p',
        SMTP_PORT: '465',
      }),
    ).toThrow('portas 25, 587 ou 2525');
  });

  it('recusa credencial SMTP pela metade', () => {
    expect(() =>
      loadEmailConfig({ SMTP_HOST: 'smtp.example', SMTP_USER: 'u' }),
    ).toThrow('devem ser configurados juntos');
  });
});
