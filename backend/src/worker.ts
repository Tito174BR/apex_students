import { NestFactory } from '@nestjs/core';
import { createServer } from 'node:http';
import { loadEnvironmentFiles } from './platform/config/load-environment.js';
import type { WorkerConfig } from './platform/config/worker-config.js';
import { WorkerModule } from './platform/workers/worker.module.js';
import {
  WORKER_CONFIG,
  WorkerRunner,
} from './platform/workers/worker-runner.js';

loadEnvironmentFiles();
process.env.PROCESS_ROLE = 'worker';

const app = await NestFactory.createApplicationContext(WorkerModule, {
  logger: ['log', 'error', 'warn'],
});
const runner = app.get(WorkerRunner);
const config = app.get<WorkerConfig>(WORKER_CONFIG);
const health = createServer((_request, response) => {
  response.statusCode = runner.healthy() ? 200 : 503;
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify({ status: runner.healthy() ? 'ok' : 'stale' }));
});
health.listen(config.healthPort, '127.0.0.1');

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  runner.stop();
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);

await runner.start();
health.close();
await app.close();
