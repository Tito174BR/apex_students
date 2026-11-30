import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './platform/http/configure-app.js';
import { RealtimeHub } from './modules/realtime/realtime-hub.js';
import { assertProductionConfig } from './platform/config/production-check.js';
import { loadEnvironmentFiles } from './platform/config/load-environment.js';

loadEnvironmentFiles();

async function bootstrap() {
  // Em produção, recusa subir com segredo de exemplo ou serviço obrigatório faltando.
  for (const warning of assertProductionConfig().warnings) {
    console.warn(`[config] ${warning}`);
  }
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  // SIGTERM do deploy: para de aceitar conexões, termina as requisições em curso, fecha o
  // realtime (1001, o cliente reconecta) e o pool do banco. Sem isso o node, PID 1 no
  // container, ignora o sinal e é morto com SIGKILL depois de 10 s.
  app.enableShutdownHooks(['SIGTERM', 'SIGINT']);
  app.get(RealtimeHub).attach(app.getHttpServer());
  await app.listen(
    process.env.PORT ?? 3000,
    process.env.HOST?.trim() || '0.0.0.0',
  );
}
await bootstrap();
