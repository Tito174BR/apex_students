import { defineConfig } from 'vitest/config';
import { loadEnvironmentFiles } from './src/platform/config/load-environment.js';

// Integração: PostgreSQL real e migrado. Escreve dados de teste, então só aceita banco local.
loadEnvironmentFiles();
const url = process.env.TEST_DATABASE_URL;
if (!url) {
  throw new Error(
    'TEST_DATABASE_URL é obrigatório para npm run test:integration',
  );
}
const host = new URL(url).hostname;
if (!['localhost', '127.0.0.1', '::1', 'database'].includes(host)) {
  throw new Error(`TEST_DATABASE_URL precisa ser local; recebido host ${host}`);
}

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.int.spec.ts'],
    fileParallelism: false,
  },
});
