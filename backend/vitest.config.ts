import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
    exclude: [
      'src/**/*.int.spec.ts',
      'src/**/*.live.spec.ts',
      'node_modules/**',
    ],
  },
});
