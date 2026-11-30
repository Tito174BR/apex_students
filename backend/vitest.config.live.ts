import { defineConfig } from 'vitest/config';
import { loadEnvironmentFiles } from './src/platform/config/load-environment.js';

// Live: chama Groq/DeepSeek de verdade com poucos tokens. Nunca roda no test:unit nem no CI padrão.
loadEnvironmentFiles();

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.live.spec.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
  },
});
