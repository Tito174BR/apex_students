import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';

interface AppliedMigration {
  name: string;
  checksum: string;
}

export async function migrate(
  databaseUrl = process.env.DATABASE_URL,
): Promise<void> {
  if (!databaseUrl) throw new Error('DATABASE_URL is required');

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    await client.query(`
      CREATE SCHEMA IF NOT EXISTS platform;
      CREATE TABLE IF NOT EXISTS platform.schema_migrations (
        name text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    const migrationsDirectory = fileURLToPath(
      new URL('./migrations/', import.meta.url),
    );
    const files = (await readdir(migrationsDirectory))
      .filter((file) => file.endsWith('.sql'))
      .sort();

    for (const name of files) {
      const sql = await readFile(
        new URL(`./migrations/${name}`, import.meta.url),
        'utf8',
      );
      const checksum = createHash('sha256').update(sql).digest('hex');
      const result = await client.query<AppliedMigration>(
        'SELECT name, checksum FROM platform.schema_migrations WHERE name = $1',
        [name],
      );
      const applied = result.rows[0];

      if (applied?.checksum === checksum) continue;
      if (applied)
        throw new Error(`Migration ${name} changed after it was applied`);

      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO platform.schema_migrations (name, checksum) VALUES ($1, $2)',
          [name, checksum],
        );
        await client.query('COMMIT');
        console.info(`Applied migration ${name}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await migrate();
}
