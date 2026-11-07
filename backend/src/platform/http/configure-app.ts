import type { INestApplication } from '@nestjs/common';

export const API_PREFIX = 'api/v1';

export function configureApp(app: INestApplication): void {
  app.enableCors({ credentials: true });
  app.setGlobalPrefix(API_PREFIX);
}
