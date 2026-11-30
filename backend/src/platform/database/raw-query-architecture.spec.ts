import { readFile, readdir } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const SOURCE_DIRECTORY = new URL('../../', import.meta.url);

describe('database architecture', () => {
  it('uses Sequelize only through raw SQL and never imports pg directly', async () => {
    const names = await readdir(SOURCE_DIRECTORY, { recursive: true });
    const sourceFiles = names.filter(
      (name) => name.endsWith('.ts') && !name.endsWith('.spec.ts'),
    );
    const sources = await Promise.all(
      sourceFiles.map(async (name) => ({
        name,
        source: await readFile(new URL(name, SOURCE_DIRECTORY), 'utf8'),
      })),
    );

    const forbidden = [
      /from ['"]pg['"]/,
      /sequelize-typescript/,
      /@nestjs\/sequelize/,
      /extends\s+Model\b/,
      /Model\.init\(/,
      /@(Table|Column|BelongsTo|HasMany)\b/,
    ];
    const violations = sources.flatMap(({ name, source }) =>
      forbidden
        .filter((pattern) => pattern.test(source))
        .map((pattern) => `${name}: ${pattern.source}`),
    );

    expect(violations).toEqual([]);
    const databaseContext = sources.find(({ name }) =>
      name.endsWith('platform/database/rls-database-context.ts'),
    );
    expect(databaseContext?.source).toContain('this.sequelize.query(sql');
  });
});
