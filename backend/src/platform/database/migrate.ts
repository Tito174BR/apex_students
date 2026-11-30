import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { QueryTypes, Sequelize } from 'sequelize';
import { loadEnvironmentFiles } from '../config/load-environment.js';

loadEnvironmentFiles();

interface AppliedMigration {
  name: string;
  checksum: string;
}

export async function migrate(
  databaseUrl = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL,
): Promise<void> {
  if (!databaseUrl)
    throw new Error('DATABASE_MIGRATION_URL or DATABASE_URL is required');

  const sequelize = new Sequelize(databaseUrl, {
    dialect: 'postgres',
    logging: false,
  });

  try {
    await sequelize.transaction(async (transaction) => {
      await sequelize.query(
        "SELECT pg_advisory_xact_lock(hashtext('app-estudantes:migrations'))",
        { transaction },
      );
      await sequelize.query(
        `
          CREATE SCHEMA IF NOT EXISTS platform;
          CREATE TABLE IF NOT EXISTS platform.schema_migrations (
            name text PRIMARY KEY,
            checksum text NOT NULL,
            applied_at timestamptz NOT NULL DEFAULT now()
          );
        `,
        { transaction },
      );
    });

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

      await sequelize.transaction(async (transaction) => {
        await sequelize.query(
          "SELECT pg_advisory_xact_lock(hashtext('app-estudantes:migrations'))",
          { transaction },
        );
        const rows = await sequelize.query<AppliedMigration>(
          'SELECT name, checksum FROM platform.schema_migrations WHERE name = $1',
          { bind: [name], type: QueryTypes.SELECT, transaction },
        );
        const applied = rows[0];

        if (applied?.checksum === checksum) return;
        if (applied)
          throw new Error(`Migration ${name} changed after it was applied`);

        await sequelize.query(
          "SELECT set_config('app.current_role', 'SERVICE', true)",
          { transaction },
        );
        await sequelize.query(sql, { transaction });
        await sequelize.query(
          'INSERT INTO platform.schema_migrations (name, checksum) VALUES ($1, $2)',
          { bind: [name, checksum], transaction },
        );
        console.info(`Applied migration ${name}`);
      });
    }
  } finally {
    await sequelize.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await migrate();
}
