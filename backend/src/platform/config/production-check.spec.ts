import { describe, expect, it } from 'vitest';
import {
  assertProductionConfig,
  checkProductionConfig,
} from './production-check.js';

const good: NodeJS.ProcessEnv = {
  APP_ENV: 'production',
  AUTH_JWT_SECRET: 'x7Qm2vLp9RzT4bNc8WdYk3HsJf6GaEu1',
  MFA_ENCRYPTION_KEY: 'p4Vn8cRt2YwQ6mLk9HsJ3dFg7BzX1aEu',
  DATABASE_URL: 'postgresql://app:Zk39sLq@db.interno:5432/apex',
  CORS_ORIGINS: 'https://app.sistemasapex.com.br',
  APP_PUBLIC_URL: 'https://app.sistemasapex.com.br',
  SMTP_HOST: 'smtp.exemplo.com',
  AI_API_KEY: 'sk-real-token',
  TRUST_PROXY: '1',
  HCAPTCHA_SECRET_KEY: 'h-secret',
  AUTH_TERMS_VERSION: '2026-10-beta-1',
};

describe('checkProductionConfig', () => {
  it('aceita uma configuração completa, sem avisos', () => {
    expect(checkProductionConfig(good)).toEqual({ errors: [], warnings: [] });
  });

  it('aceita Sender sem SMTP_HOST e exige credenciais e STARTTLS', () => {
    const { SMTP_HOST: _host, ...withoutHost } = good;
    expect(
      checkProductionConfig({
        ...withoutHost,
        SMTP_PROVIDER: 'sender',
        SMTP_USER: 'apex-smtp',
        SMTP_PASSWORD: 'real-smtp-password',
      }),
    ).toEqual({ errors: [], warnings: [] });

    const invalid = checkProductionConfig({
      ...withoutHost,
      SMTP_PROVIDER: 'sender',
      SMTP_SECURE: 'true',
      SMTP_REQUIRE_TLS: 'false',
      SMTP_VERIFY_ON_START: 'false',
    });
    const text = invalid.errors.join('\n');
    for (const name of [
      'SMTP_USER',
      'SMTP_PASSWORD',
      'SMTP_SECURE',
      'SMTP_REQUIRE_TLS',
      'SMTP_VERIFY_ON_START',
    ]) {
      expect(text, name).toContain(name);
    }
  });

  it('recusa o ambiente de exemplo inteiro, listando todos os problemas', () => {
    const report = checkProductionConfig({
      APP_ENV: 'production',
      AUTH_JWT_SECRET: 'replace-with-at-least-32-random-bytes',
      DATABASE_URL:
        'postgresql://app:local-development-only@localhost:5432/app',
      CORS_ORIGINS: 'http://localhost:5173',
      APP_PUBLIC_URL: 'http://localhost:5173',
      AI_API_KEY: 'replace-with-your-token',
    });
    const variables = report.errors.map((e) => e.split(':')[0]);
    for (const name of [
      'AUTH_JWT_SECRET',
      'DATABASE_URL',
      'CORS_ORIGINS',
      'APP_PUBLIC_URL',
      'SMTP_HOST',
      'AI_API_KEY',
    ]) {
      expect(variables, name).toContain(name);
    }
  });

  it('aceita qualquer chave de provedor de IA e recusa provedor desconhecido', () => {
    const { AI_API_KEY: _legacy, ...rest } = good;
    expect(
      checkProductionConfig({ ...rest, GROQ_API_KEY: 'gsk-real' }).errors,
    ).toEqual([]);
    expect(
      checkProductionConfig({
        ...rest,
        DEEPSEEK_API_KEY: 'sk-real',
        AI_PROVIDER: 'apex',
      }).errors.map((e) => e.split(':')[0]),
    ).toEqual(['AI_PROVIDER']);
  });

  it('segredo curto não vale, nem o padrão de desenvolvimento do Compose', () => {
    expect(
      checkProductionConfig({
        ...good,
        AUTH_JWT_SECRET: 'curto',
      }).errors.join(),
    ).toContain('AUTH_JWT_SECRET');
    expect(
      checkProductionConfig({
        ...good,
        AUTH_JWT_SECRET: 'local-development-auth-secret-change-me',
      }).errors.join(),
    ).toContain('AUTH_JWT_SECRET');
  });

  it('CORS exige https e rejeita misturar localhost', () => {
    const mixed = checkProductionConfig({
      ...good,
      CORS_ORIGINS: 'https://app.sistemasapex.com.br,http://localhost:5173',
    });
    expect(mixed.errors.join()).toContain('CORS_ORIGINS');
  });

  it('só aceita PostgreSQL no loopback com autorização explícita', () => {
    const local = {
      ...good,
      DATABASE_URL: 'postgresql://app:real-password@127.0.0.1:5433/aurora',
    };
    expect(checkProductionConfig(local).errors.join()).toContain(
      'DATABASE_ALLOW_LOOPBACK',
    );
    expect(
      checkProductionConfig({
        ...local,
        DATABASE_ALLOW_LOOPBACK: 'true',
      }).errors,
    ).toEqual([]);
  });

  it('exige credenciais reais quando há storage, pagamentos ou RAG', () => {
    const report = checkProductionConfig({
      ...good,
      OBJECT_STORAGE_ENDPOINT: 'http://rustfs:9000',
      OBJECT_STORAGE_ACCESS_KEY: 'rustfsadmin',
      OBJECT_STORAGE_SECRET_KEY: 'local-development-rustfs-secret',
      PAYMENTS_API_URL: 'https://pagamentos.interno',
      RAG_BASE_URL: 'http://rag:8091',
      AGENT_IDENTITY_SECRET: 'curto',
      RAG_INTERNAL_TOKEN: 'replace-with-existing-rag-internal-token',
    });
    const text = report.errors.join('\n');
    for (const name of [
      'OBJECT_STORAGE_ACCESS_KEY',
      'OBJECT_STORAGE_SECRET_KEY',
      'PAYMENTS_INTERNAL_API_KEY',
      'PAYMENTS_CONSUMER_WEBHOOK_TOKEN',
      'AGENT_IDENTITY_SECRET',
      'RAG_INTERNAL_TOKEN',
    ]) {
      expect(text, name).toContain(name);
    }
  });

  it('bloqueia produção sem proxy explícito e captcha', () => {
    const { TRUST_PROXY: _a, HCAPTCHA_SECRET_KEY: _b, ...rest } = good;
    const report = checkProductionConfig(rest);
    expect(report.errors.join()).toContain('TRUST_PROXY');
    expect(report.errors.join()).toContain('HCAPTCHA_SECRET_KEY');
  });

  it('recusa TRUST_PROXY=true porque permite falsificar o IP', () => {
    expect(
      checkProductionConfig({ ...good, TRUST_PROXY: 'true' }).errors.join(),
    ).toContain('TRUST_PROXY');
    expect(
      checkProductionConfig({ ...good, TRUST_PROXY: 'none' }).errors,
    ).toEqual([]);
  });
});

describe('assertProductionConfig', () => {
  it('fora de produção não verifica nada', () => {
    expect(assertProductionConfig({ APP_ENV: 'development' })).toEqual({
      errors: [],
      warnings: [],
    });
  });

  it('em produção lança com todos os problemas de uma vez', () => {
    expect(() => assertProductionConfig({ APP_ENV: 'production' })).toThrow(
      /Configuração de produção inválida[\s\S]*AUTH_JWT_SECRET[\s\S]*DATABASE_URL/,
    );
  });

  it('em produção com tudo certo devolve só os avisos', () => {
    const { AUTH_TERMS_VERSION: _ignored, ...rest } = good;
    expect(assertProductionConfig(rest).warnings.length).toBeGreaterThan(0);
  });

  it('exige chave do MFA própria e não reaproveita o segredo do JWT', () => {
    const { MFA_ENCRYPTION_KEY: _key, ...withoutKey } = good;
    expect(checkProductionConfig(withoutKey).errors.join()).toContain(
      'MFA_ENCRYPTION_KEY',
    );
    expect(
      checkProductionConfig({
        ...good,
        MFA_ENCRYPTION_KEY: good.AUTH_JWT_SECRET,
      }).errors.join(),
    ).toContain('MFA_ENCRYPTION_KEY');
  });
});
