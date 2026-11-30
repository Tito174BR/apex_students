import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const read = async (path: string) =>
  readFile(new URL(path, import.meta.url), 'utf8');

describe('migration startup regression', () => {
  it('blocks production startup until migrations finish', async () => {
    const [backendPackage, dockerfile, entrypoint] = await Promise.all([
      read('../../../package.json'),
      read('../../../Dockerfile'),
      read('./migrate-and-start.ts'),
    ]);

    expect(JSON.parse(backendPackage).scripts['start:prod']).toContain(
      'migrate-and-start.js',
    );
    expect(dockerfile).toContain(
      'CMD ["node", "backend/dist/platform/database/migrate-and-start.js"]',
    );
    expect(entrypoint).toContain('await migrate()');
    expect(entrypoint.indexOf('await migrate()')).toBeLessThan(
      entrypoint.indexOf("await import('../../main.js')"),
    );
  });

  it('gates the Compose API on a successful migration job', async () => {
    const compose = await read('../../../../docker-compose.yml');

    expect(compose).toContain('migrations:');
    expect(compose).toContain(
      'command: ["yarn", "workspace", "@app-estudantes/backend", "db:migrate"]',
    );
    expect(compose).toContain('condition: service_completed_successfully');
  });

  it('serializes concurrent migration runners', async () => {
    const runner = await read('./migrate.ts');

    expect(runner).toContain('pg_advisory_xact_lock');
    expect(runner.indexOf('pg_advisory_xact_lock')).toBeLessThan(
      runner.indexOf('CREATE SCHEMA IF NOT EXISTS platform'),
    );
    expect(runner.indexOf('pg_advisory_xact_lock')).toBeLessThan(
      runner.indexOf('INSERT INTO platform.schema_migrations'),
    );
  });

  it('carrega automaticamente o .env antes de resolver a conexão', async () => {
    const runner = await read('./migrate.ts');

    expect(runner).toContain('loadEnvironmentFiles();');
    expect(runner.indexOf('loadEnvironmentFiles();')).toBeLessThan(
      runner.indexOf('export async function migrate'),
    );
  });

  it('uses a transaction-local service context for RLS-protected seed data', async () => {
    const runner = await read('./migrate.ts');

    expect(runner).toContain("set_config('app.current_role', 'SERVICE', true)");
    expect(runner.indexOf("set_config('app.current_role'")).toBeLessThan(
      runner.indexOf('await sequelize.query(sql'),
    );
  });
});
