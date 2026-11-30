import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  assertCanStartImport,
  type ImportMatch,
} from '../../core/content/content-import.js';
import type { ContentImportUsage } from '../../core/ports/content-import-repository.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresAuthRepository } from '../identity/postgres-auth.repository.js';
import { PostgresContentImportRepository } from './postgres-content-import.repository.js';

// Roda só com um banco migrado: DATABASE_URL=... npm run test:unit --workspace backend
const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)('PostgresContentImportRepository', () => {
  let sequelize: Sequelize;
  let repository: PostgresContentImportRepository;
  const tag = randomUUID();
  const users: string[] = [];

  async function newUser(name: string): Promise<string> {
    const account = await new PostgresAuthRepository(
      new RlsDatabaseContext(sequelize),
    ).createPasswordAccount({
      email: `${name}-${tag}@example.test`,
      passwordHash:
        '$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHQ$aGFzaGhhc2hoYXNoaGFzaGhhc2g',
      status: 'ACTIVE',
      emailVerified: true,
      name,
      birthDate: '2000-01-01',
      username: `${name}${tag.slice(0, 6)}`,
      discriminator: '0001',
      termsVersion: 'test',
    });
    users.push(account.id);
    return account.id;
  }

  beforeAll(async () => {
    sequelize = new Sequelize(databaseUrl!, {
      dialect: 'postgres',
      logging: false,
    });
    repository = new PostgresContentImportRepository(
      new RlsDatabaseContext(sequelize),
    );
  });

  afterAll(async () => {
    for (const id of users) {
      // A organização criada junto com a conta segura o usuário (ON DELETE RESTRICT).
      await sequelize.query(
        'DELETE FROM identity.organizations WHERE created_by=$1',
        { bind: [id] },
      );
      await sequelize.query('DELETE FROM identity.users WHERE id=$1', {
        bind: [id],
      });
    }
    await sequelize.close();
  });

  it('dois envios juntos: só um começa (uma importação por vez)', async () => {
    const user = await newUser('conc');
    const results = await Promise.allSettled([
      repository.create(user, 'STUDENT', 'md', assertCanStartImport),
      repository.create(user, 'STUDENT', 'md', assertCanStartImport),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((r) => r.status === 'rejected');
    expect(rejected?.reason).toMatchObject({ code: 'IMPORT_IN_PROGRESS' });
  });

  it('conta as importações do dia e ignora as que já terminaram no "em andamento"', async () => {
    const user = await newUser('dia');
    const first = await repository.create(user, 'STUDENT', 'md', () => {});
    await repository.update(user, 'STUDENT', first, { status: 'FALHOU' });
    let usage: ContentImportUsage | null = null;
    await repository.create(user, 'STUDENT', 'pdf', (u) => (usage = u));
    expect(usage).toEqual({ inProgress: 0, startedToday: 1 });
  });

  it('grava e lê de volta títulos, ligações e lacunas', async () => {
    const user = await newUser('rw');
    const id = await repository.create(user, 'STUDENT', 'docx', () => {});
    const match: ImportMatch = {
      heading: 'Funções do 1º grau',
      topicId: randomUUID(),
      topic: 'Funções',
      subject: 'Matemática',
      inObjective: true,
    };
    await repository.update(user, 'STUDENT', id, {
      status: 'ANALISADA',
      headings: ['Funções do 1º grau', 'Química'],
      matched: [match],
      unmatched: ['Química'],
    });
    const found = await repository.find(user, 'STUDENT', id);
    expect(found).toMatchObject({
      kind: 'docx',
      status: 'ANALISADA',
      headings: ['Funções do 1º grau', 'Química'],
      matched: [match],
      unmatched: ['Química'],
    });
    expect(await repository.find(user, 'STUDENT', randomUUID())).toBeNull();
  });

  it('a conta só enxerga as próprias importações (RLS)', async () => {
    const owner = await newUser('dono');
    const other = await newUser('outro');
    const id = await repository.create(owner, 'STUDENT', 'md', () => {});
    expect(await repository.find(other, 'STUDENT', id)).toBeNull();
  });

  it('lacunas: só aparece o título pedido por 2 contas ou mais, sem identificar ninguém', async () => {
    const a = await newUser('lacunaa');
    const b = await newUser('lacunab');
    const shared = `Química ${tag}`;
    const alone = `Nome Próprio ${tag}`;
    for (const [user, unmatched] of [
      [a, [shared, alone]],
      [b, [shared.toUpperCase()]],
    ] as const) {
      const id = await repository.create(user, 'STUDENT', 'md', () => {});
      await repository.update(user, 'STUDENT', id, {
        status: 'ANALISADA',
        unmatched,
      });
    }
    const gaps = (await repository.gaps(randomUUID(), 30)).filter((gap) =>
      gap.term.includes(tag.toLowerCase()),
    );
    expect(gaps).toEqual([
      expect.objectContaining({
        term: shared.toLowerCase(),
        accounts: 2,
        requests: 2,
      }),
    ]);
    expect(JSON.stringify(gaps)).not.toContain(a);
  });

  it('sugestão: só o dono marca e retira; o painel vê os títulos sem a conta (BR-IMPORT-006)', async () => {
    const owner = await newUser('sugere');
    const other = await newUser('sugerex');
    const id = await repository.create(owner, 'STUDENT', 'md', () => {});
    const headings = [`Unidade ${tag}`, 'Funções'];
    await repository.update(owner, 'STUDENT', id, {
      status: 'ANALISADA',
      headings,
      unmatched: [headings[0]!],
    });
    const mine = (suggestions: { id: string }[]) =>
      suggestions.filter((s) => s.id === id);

    expect(await repository.suggest(other, 'STUDENT', id, () => {})).toBeNull();
    expect(mine(await repository.suggestions(randomUUID(), 30))).toEqual([]);

    const first = await repository.suggest(owner, 'STUDENT', id, () => {});
    expect(first).not.toBeNull();
    expect((await repository.find(owner, 'STUDENT', id))!.suggestedAt).toBe(
      first,
    );
    await repository.suggest(owner, 'STUDENT', id, () => {});
    expect((await repository.find(owner, 'STUDENT', id))!.suggestedAt).toBe(
      first,
    );
    const seen = mine(await repository.suggestions(randomUUID(), 30));
    expect(seen).toEqual([
      { id, kind: 'md', headings, unmatched: 1, suggestedAt: first },
    ]);
    expect(JSON.stringify(seen)).not.toContain(owner);
    expect(
      (await repository.listMine(owner, 'STUDENT', 10)).map((r) => r.id),
    ).toEqual([id]);

    expect(await repository.withdrawSuggestion(other, 'STUDENT', id)).toBe(
      false,
    );
    expect(await repository.withdrawSuggestion(owner, 'STUDENT', id)).toBe(
      true,
    );
    expect(mine(await repository.suggestions(randomUUID(), 30))).toEqual([]);
  });

  it('o teto de sugestões é decidido dentro da transação, mesmo com dois envios juntos', async () => {
    const user = await newUser('tetosug');
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const id = await repository.create(user, 'STUDENT', 'md', () => {});
      await repository.update(user, 'STUDENT', id, { status: 'FALHOU' });
      ids.push(id);
    }
    // Teto de 2 só neste teste: o que vale é a contagem ser feita com a conta travada.
    const atMostTwo = (others: number) => {
      if (others >= 2) throw new Error('teto');
    };
    const results = await Promise.allSettled(
      ids.map((id) => repository.suggest(user, 'STUDENT', id, atMostTwo)),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
    // Reenviar uma que já está marcada não conta contra si mesma.
    const marked = ids.find((_, i) => results[i]!.status === 'fulfilled')!;
    await expect(
      repository.suggest(user, 'STUDENT', marked, atMostTwo),
    ).resolves.not.toBeNull();
  });

  it('apagar limpa o conteúdo e a sugestão, mas a importação continua contando no teto do dia (BR-IMPORT-007)', async () => {
    const owner = await newUser('apaga');
    const other = await newUser('apagax');
    const id = await repository.create(owner, 'STUDENT', 'md', () => {});
    expect(await repository.erase(owner, 'STUDENT', id)).toBe(false); // ainda lendo
    await repository.update(owner, 'STUDENT', id, {
      status: 'ANALISADA',
      headings: ['Funções'],
      unmatched: ['Funções'],
    });
    await repository.suggest(owner, 'STUDENT', id, () => {});

    expect(await repository.erase(other, 'STUDENT', id)).toBe(false);
    expect(await repository.erase(owner, 'STUDENT', id)).toBe(true);
    expect(await repository.find(owner, 'STUDENT', id)).toMatchObject({
      status: 'FALHOU',
      headings: [],
      matched: [],
      unmatched: [],
      suggestedAt: null,
    });
    expect(
      (await repository.suggestions(randomUUID(), 30)).filter(
        (s) => s.id === id,
      ),
    ).toEqual([]);

    let usage: ContentImportUsage | null = null;
    await repository.create(owner, 'STUDENT', 'pdf', (u) => (usage = u));
    // A apagada continua valendo 1 (a contagem é feita antes de inserir a nova).
    expect(usage).toEqual({ inProgress: 0, startedToday: 1 });
  });
});
