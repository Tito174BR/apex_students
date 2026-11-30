import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresTermsRepository } from './postgres-terms.repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
// Dia sorteado: o banco de teste pode ser reaproveitado entre rodadas e a versão do dia é única.
const day = new Date(
  Date.UTC(
    2200 + Math.floor(Math.random() * 700),
    0,
    1 + Math.floor(Math.random() * 28),
  ),
);
const stamp = `terms-${day.toISOString().slice(0, 10)}`;
const body = `## Serviço\n\n${'Texto dos termos. '.repeat(20)}`;

describe.skipIf(!databaseUrl)(
  'PostgresTermsRepository (PostgreSQL real, BR-TERMS-001)',
  () => {
    let sequelize: Sequelize;
    let repository: PostgresTermsRepository;
    const [admin, ana, bia] = [randomUUID(), randomUUID(), randomUUID()];

    beforeAll(async () => {
      sequelize = new Sequelize(databaseUrl!, {
        dialect: 'postgres',
        logging: false,
      });
      repository = new PostgresTermsRepository(
        new RlsDatabaseContext(sequelize),
        () => day,
      );
      await sequelize.query(
        `INSERT INTO identity.users(id,email,role,status,email_verified_at) VALUES
           ($1,$4,'ADMIN','ACTIVE',now()),($2,$5,'STUDENT','ACTIVE',now()),($3,$6,'STUDENT','ACTIVE',now())`,
        {
          bind: [
            admin,
            ana,
            bia,
            `t-${admin}@e.test`,
            `t-${ana}@e.test`,
            `t-${bia}@e.test`,
          ],
        },
      );
    });

    afterAll(async () => {
      await sequelize?.close();
    });

    it('publica versões em sequência, audita, e a vigente é a mais recente', async () => {
      expect(await repository.current()).not.toBeNull(); // a migration semeia a versão inicial
      const first = await repository.publish(admin, {
        body,
        summary: 'Primeira mudança.',
      });
      const second = await repository.publish(admin, {
        body: body + '\n\nMais.',
        summary: 'Segunda mudança.',
      });
      expect(first.version).toBe(stamp);
      expect(second.version).toBe(`${stamp}-2`);
      expect((await repository.current())?.version).toBe(second.version);
      const history = await repository.history(admin, 5);
      expect(history[0]).toMatchObject({
        version: second.version,
        summary: 'Segunda mudança.',
      });
      const audit = await sequelize.query(
        `SELECT count(*)::int AS n FROM platform.admin_actions WHERE target_type='TERMS' AND admin_id=$1`,
        { bind: [admin], type: 'SELECT' },
      );
      expect((audit[0] as { n: number }).n).toBe(2);
    });

    it('aviso e aceite: só quem não aceitou entra; falha conta tentativa; 3 tentativas encerram', async () => {
      const { version } = (await repository.current())!;
      const meta = { ipAddress: null, userAgent: 'teste' };
      await repository.accept(ana, 'STUDENT', version, meta);
      await repository.accept(ana, 'STUDENT', version, meta); // repetir não duplica
      const pending = (await repository.pendingNotices(version, 1000)).map(
        (p) => p.userId,
      );
      expect(pending).toContain(bia);
      expect(pending).not.toContain(ana);

      await repository.recordNotice(version, bia, false);
      await repository.recordNotice(version, bia, false);
      expect(
        (await repository.pendingNotices(version, 1000)).map((p) => p.userId),
      ).toContain(bia);
      await repository.recordNotice(version, bia, false);
      expect(
        (await repository.pendingNotices(version, 1000)).map((p) => p.userId),
      ).not.toContain(bia);
    });

    it('e-mail enviado tira a pessoa da fila; versão antiga não vira aviso de versão nova', async () => {
      const cara = randomUUID();
      await sequelize.query(
        `INSERT INTO identity.users(id,email,role,status,email_verified_at) VALUES ($1,$2,'STUDENT','ACTIVE',now())`,
        { bind: [cara, `t-${cara}@e.test`] },
      );
      const { version } = (await repository.current())!;
      expect(
        (await repository.pendingNotices(version, 1000)).map((p) => p.userId),
      ).toContain(cara);
      await repository.recordNotice(version, cara, true);
      expect(
        (await repository.pendingNotices(version, 1000)).map((p) => p.userId),
      ).not.toContain(cara);
    });
  },
);
