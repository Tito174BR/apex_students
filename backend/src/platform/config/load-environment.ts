import { resolve } from 'node:path';

type EnvLoader = (path: string) => void;

/**
 * Carrega o `.env` canônico do monorepo quando ele existe. Variáveis já
 * fornecidas pelo shell, Docker ou CI têm precedência no `process.loadEnvFile`.
 */
export function loadEnvironmentFiles(
  cwd = process.cwd(),
  load: EnvLoader = (path) => process.loadEnvFile(path),
): string[] {
  const loaded: string[] = [];
  const candidates = new Set([resolve(cwd, '.env'), resolve(cwd, '../.env')]);
  if (cwd === process.cwd()) {
    candidates.add(resolve(import.meta.dirname, '../../../../.env'));
  }

  for (const path of candidates) {
    try {
      load(path);
      loaded.push(path);
    } catch (error) {
      const code =
        error instanceof Error && 'code' in error ? error.code : undefined;
      if (code !== 'ENOENT') throw error;
    }
  }
  return loaded;
}
