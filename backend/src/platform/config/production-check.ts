// Verificação de partida em produção: o app recusa subir com segredo de exemplo,
// endereço local ou serviço obrigatório faltando. Roda só com APP_ENV=production.

import { loadAiConfig } from './ai-config.js';

export interface ProductionReport {
  errors: string[];
  warnings: string[];
}

const PLACEHOLDER =
  /replace-with|change-me|local-development|^changeme$|^password$/i;
const KNOWN_DEFAULTS = new Set(['rustfsadmin', 'local-development-only']);

function value(env: NodeJS.ProcessEnv, name: string): string {
  return env[name]?.trim() ?? '';
}

function isPlaceholder(text: string): boolean {
  return PLACEHOLDER.test(text) || KNOWN_DEFAULTS.has(text);
}

function isLocal(url: string): boolean {
  return /localhost|127\.0\.0\.1|0\.0\.0\.0|host\.docker\.internal/i.test(url);
}

export function checkProductionConfig(
  env: NodeJS.ProcessEnv = process.env,
): ProductionReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const need = (name: string, ok: boolean, why: string) => {
    if (!ok) errors.push(`${name}: ${why}`);
  };

  const jwt = value(env, 'AUTH_JWT_SECRET');
  need(
    'AUTH_JWT_SECRET',
    jwt.length >= 32 && !isPlaceholder(jwt),
    'defina um segredo aleatório de pelo menos 32 caracteres (não o do exemplo)',
  );

  const mfaKey = value(env, 'MFA_ENCRYPTION_KEY');
  need(
    'MFA_ENCRYPTION_KEY',
    mfaKey.length >= 32 && !isPlaceholder(mfaKey) && mfaKey !== jwt,
    'defina uma chave aleatória de pelo menos 32 caracteres, diferente do AUTH_JWT_SECRET',
  );

  const database = value(env, 'DATABASE_URL');
  const databaseLoopbackAllowed =
    value(env, 'DATABASE_ALLOW_LOOPBACK').toLowerCase() === 'true';
  need('DATABASE_URL', database !== '', 'obrigatório em produção');
  need(
    'DATABASE_URL',
    database === '' || !isLocal(database) || databaseLoopbackAllowed,
    'localhost exige DATABASE_ALLOW_LOOPBACK=true e serviços presos ao mesmo host',
  );
  need(
    'DATABASE_URL',
    !database.includes('local-development-only'),
    'ainda usa a senha de exemplo do banco',
  );

  const origins = value(env, 'CORS_ORIGINS')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  need(
    'CORS_ORIGINS',
    origins.length > 0 &&
      origins.every((o) => o.startsWith('https://') && !isLocal(o)),
    'liste só endereços https públicos do frontend (sem localhost)',
  );

  const appUrl = value(env, 'APP_PUBLIC_URL');
  need(
    'APP_PUBLIC_URL',
    appUrl.startsWith('https://') && !isLocal(appUrl),
    'endereço https público do app: monta o link do e-mail de confirmação e a logo',
  );

  const smtpProvider = value(env, 'SMTP_PROVIDER').toLowerCase();
  const smtpHost = value(env, 'SMTP_HOST');
  need(
    'SMTP_HOST',
    smtpHost !== '' || smtpProvider === 'sender',
    'a confirmação de e-mail é obrigatória em produção e sem SMTP o cadastro por senha falha',
  );
  if (smtpProvider === 'sender') {
    need(
      'SMTP_USER',
      value(env, 'SMTP_USER') !== '',
      'o Sender exige o usuário SMTP criado no painel transacional',
    );
    need(
      'SMTP_PASSWORD',
      value(env, 'SMTP_PASSWORD') !== '' &&
        !isPlaceholder(value(env, 'SMTP_PASSWORD')),
      'o Sender exige uma senha SMTP real',
    );
    need(
      'SMTP_SECURE',
      value(env, 'SMTP_SECURE') !== 'true',
      'o Sender usa STARTTLS; configure false ou deixe vazio',
    );
    need(
      'SMTP_REQUIRE_TLS',
      value(env, 'SMTP_REQUIRE_TLS') !== 'false',
      'não desative STARTTLS no Sender',
    );
    need(
      'SMTP_VERIFY_ON_START',
      value(env, 'SMTP_VERIFY_ON_START') !== 'false',
      'em produção o relay deve ser validado antes de a API ficar pronta',
    );
  }

  const aiKeys = ['GROQ_API_KEY', 'DEEPSEEK_API_KEY', 'AI_API_KEY']
    .map((name) => value(env, name))
    .filter((key) => key !== '');
  need(
    'AI_API_KEY',
    aiKeys.length > 0 && !aiKeys.some(isPlaceholder),
    'defina GROQ_API_KEY e/ou DEEPSEEK_API_KEY (AI_API_KEY é o nome legado) sem placeholder',
  );
  let aiConfigError = '';
  try {
    loadAiConfig(env);
  } catch (error) {
    aiConfigError = error instanceof Error ? error.message : 'inválida';
  }
  need('AI_PROVIDER', aiConfigError === '', aiConfigError);

  if (value(env, 'OBJECT_STORAGE_ENDPOINT') !== '') {
    for (const name of [
      'OBJECT_STORAGE_ACCESS_KEY',
      'OBJECT_STORAGE_SECRET_KEY',
    ]) {
      const secret = value(env, name);
      need(
        name,
        secret !== '' && !isPlaceholder(secret),
        'credencial de exemplo ou vazia',
      );
    }
  }

  if (value(env, 'PAYMENTS_API_URL') !== '') {
    const paymentsUrl = value(env, 'PAYMENTS_API_URL');
    need(
      'PAYMENTS_API_URL',
      paymentsUrl.startsWith('https://') || isPrivateHttp(paymentsUrl),
      'https, ou http só para host privado (rede interna do Docker/VPN)',
    );
    need(
      'PAYMENTS_INTERNAL_API_KEY',
      value(env, 'PAYMENTS_INTERNAL_API_KEY') !== '',
      'obrigatória quando PAYMENTS_API_URL está definida',
    );
    need(
      'PAYMENTS_CONSUMER_WEBHOOK_TOKEN',
      value(env, 'PAYMENTS_CONSUMER_WEBHOOK_TOKEN') !== '',
      'sem ele a rota de eventos de pagamento não autentica a Aurora',
    );
  }

  if (value(env, 'RAG_BASE_URL') !== '') {
    const identity = value(env, 'AGENT_IDENTITY_SECRET');
    need(
      'AGENT_IDENTITY_SECRET',
      identity.length >= 32 && !isPlaceholder(identity),
      'pelo menos 32 caracteres e diferente do exemplo',
    );
    need(
      'RAG_INTERNAL_TOKEN',
      value(env, 'RAG_INTERNAL_TOKEN') !== '' &&
        !isPlaceholder(value(env, 'RAG_INTERNAL_TOKEN')),
      'token interno do RAG de exemplo ou vazio',
    );
  }

  const trustProxy = value(env, 'TRUST_PROXY').toLowerCase();
  need(
    'TRUST_PROXY',
    trustProxy === 'none' || /^[1-9]\d*$/.test(trustProxy),
    'use "none" sem proxy ou o número exato de proxies reversos; true não é seguro',
  );
  need(
    'HCAPTCHA_SECRET_KEY',
    value(env, 'HCAPTCHA_SECRET_KEY') !== '',
    'obrigatória em produção para proteger login e cadastro',
  );
  if (value(env, 'AUTH_TERMS_VERSION') === '') {
    warnings.push('AUTH_TERMS_VERSION: usando a versão padrão dos termos.');
  }

  return { errors, warnings };
}

/** Lança com todos os problemas de uma vez, para o operador corrigir de uma só vez. */
export function assertProductionConfig(
  env: NodeJS.ProcessEnv = process.env,
): ProductionReport {
  if (env.APP_ENV !== 'production') return { errors: [], warnings: [] };
  const report = checkProductionConfig(env);
  if (report.errors.length > 0) {
    throw new Error(
      `Configuração de produção inválida:\n${report.errors.map((e) => `  - ${e}`).join('\n')}`,
    );
  }
  return report;
}

/** http só é aceito em host que não sai da máquina/rede privada. */
function isPrivateHttp(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return (
      protocol === 'http:' &&
      (!hostname.includes('.') ||
        /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(hostname))
    );
  } catch {
    return false;
  }
}
