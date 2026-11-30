import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadEnvironmentFiles } from './load-environment.js';

const KEY = 'APEX_ENV_AUTOLOAD_REGRESSION';
const roots: string[] = [];

afterEach(async () => {
  delete process.env[KEY];
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

describe('loadEnvironmentFiles', () => {
  it('encontra o .env da raiz quando o comando roda dentro de backend', async () => {
    const root = await mkdtemp(join(tmpdir(), 'apex-env-'));
    roots.push(root);
    const backend = join(root, 'backend');
    await mkdir(backend);
    await writeFile(join(root, '.env'), `${KEY}=from-root\n`, 'utf8');

    loadEnvironmentFiles(backend);

    expect(process.env[KEY]).toBe('from-root');
  });

  it('não sobrescreve variável fornecida pelo shell ou pelo container', async () => {
    const root = await mkdtemp(join(tmpdir(), 'apex-env-'));
    roots.push(root);
    await writeFile(join(root, '.env'), `${KEY}=from-file\n`, 'utf8');
    process.env[KEY] = 'from-runtime';

    loadEnvironmentFiles(root);

    expect(process.env[KEY]).toBe('from-runtime');
  });
});
