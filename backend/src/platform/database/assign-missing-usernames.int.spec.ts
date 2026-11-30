import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const migration = readFileSync(
  new URL('./migrations/098_assign_missing_usernames.sql', import.meta.url),
  'utf8',
);

// Regressão: contas sem username caíam todas em student#0000 e o 2º a abrir o social tomava 500.
describe.skipIf(!databaseUrl)('098_assign_missing_usernames', () => {
  let sequelize: Sequelize;
  const tag = randomBytes(4).toString('hex');
  const handle = `cao_${tag}`;
  const [first, second, holder] = [randomUUID(), randomUUID(), randomUUID()];

  beforeAll(async () => {
    sequelize = new Sequelize(databaseUrl!, {
      dialect: 'postgres',
      logging: false,
    });
    for (const id of [first, second, holder]) {
      await sequelize.query(
        `INSERT INTO identity.users(id,email,role,status) VALUES($1,$2,'STUDENT','ACTIVE')`,
        { bind: [id, `u098-${id}@example.test`] },
      );
    }
    for (const id of [first, second]) {
      await sequelize.query(
        `INSERT INTO identity.student_profiles(user_id,display_name) VALUES($1,$2)`,
        { bind: [id, `Ção ${tag}`] },
      );
    }
    // Já ocupam o handle: #0000 na identidade e #0003 num perfil social desatualizado.
    await sequelize.query(
      `INSERT INTO identity.student_profiles(user_id,display_name,username,discriminator)
       VALUES($1,'Dono',$2,'0000')`,
      { bind: [holder, handle] },
    );
    await sequelize.query(
      `INSERT INTO social.profiles(user_id,name,username,discriminator) VALUES($1,'Dono',$2,'0003')`,
      { bind: [holder, handle] },
    );
  });

  afterAll(async () => {
    await sequelize.query('DELETE FROM identity.users WHERE id = ANY($1)', {
      bind: [[first, second, holder]],
    });
    await sequelize.close();
  });

  it('dá a cada conta sem username um handle livre e é reexecutável', async () => {
    await sequelize.query(migration);
    await sequelize.query(migration);

    const [rows] = await sequelize.query(
      `SELECT user_id, username, discriminator FROM identity.student_profiles
       WHERE user_id = ANY($1) ORDER BY user_id`,
      { bind: [[first, second]] },
    );
    expect(
      (rows as { username: string; discriminator: string }[])
        .map((r) => `${r.username}#${r.discriminator}`)
        .sort(),
    ).toEqual([`${handle}#0004`, `${handle}#0005`]);
  });
});
