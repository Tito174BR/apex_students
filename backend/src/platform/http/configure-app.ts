import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import {
  metricsMiddleware,
  startMemorySampler,
} from '../observability/request-metrics.js';

export const API_PREFIX = 'api/v1';

/** Maior corpo JSON aceito: cobre a capa de perfil (até ~700 mil caracteres em base64). */
export const JSON_BODY_LIMIT = '1mb';

/**
 * `TRUST_PROXY` = quantos proxies reversos existem na frente da API (ex.: 1). Sem isso,
 * atrás de um proxy todo mundo parece ter o IP do proxy e os limites de requisição
 * passam a valer para todos juntos.
 */
export function readTrustProxy(value: string | undefined): number | undefined {
  const text = value?.trim().toLowerCase();
  if (!text || text === 'none') return undefined;
  if (text === 'true' || text === 'false' || text === '0') {
    throw new Error(
      'TRUST_PROXY deve ser "none" ou o número exato de proxies reversos',
    );
  }
  const hops = Number(text);
  if (!Number.isInteger(hops) || hops <= 0) {
    throw new Error(
      'TRUST_PROXY deve ser "none" ou um número inteiro positivo',
    );
  }
  return hops;
}

export function configureApp(app: INestApplication): void {
  const origins = (process.env.CORS_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({ origin: origins, credentials: true });
  app.setGlobalPrefix(API_PREFIX);
  app.use(helmet());
  app.use(metricsMiddleware);
  startMemorySampler();

  const express = app as NestExpressApplication;
  express.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  const proxy = readTrustProxy(process.env.TRUST_PROXY);
  if (proxy !== undefined) express.set('trust proxy', proxy);
}
