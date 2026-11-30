import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertCanPersonalize } from '../../core/content/personal-topic.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresAuthRepository } from '../identity/postgres-auth.repository.js';
import { PostgresPersonalTopicRepository } from './postgres-personal-topic.repository.js';

// Roda só com um banco migrado: DATABASE_URL=... npm run test:unit --workspace backend
const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)('PostgresPersonalTopicRepository', () => {
  let sequelize: Sequelize;
  let repository: PostgresPersonalTopicRepository;
  let database: RlsDatabaseContext;
  const tag = randomUUID();
  const users: string[] = [];
  const allow =
    (research: boolean) =>
    (
      usage: {
        existing: number;
        researchThisMonth: number;
        contentImportIds: string[];
      },
      adding: number,
    ) =>
      assertCanPersonalize({ ...usage, adding, research, researchLimit: 6 });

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

  beforeAll(() => {
    sequelize = new Sequelize(databaseUrl!, {
      dialect: 'postgres',
      logging: false,
    });
    database = new RlsDatabaseContext(sequelize);
    repository = new PostgresPersonalTopicRepository(database);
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

  it('cria em ordem, ignora título repetido e lê de volta com a pesquisa pendente', async () => {
    const user = await newUser('criar');
    const created = await repository.create(
      user,
      'STUDENT',
      { importId: null, titles: ['Química', 'Biologia'], research: true },
      allow(true),
    );
    expect(created.map((c) => c.title)).toEqual(['Química', 'Biologia']);
    const again = await repository.create(
      user,
      'STUDENT',
      { importId: null, titles: ['Química', 'Física'], research: false },
      allow(false),
    );
    expect(again.map((c) => c.title)).toEqual(['Física']);
    const list = await repository.list(user, 'STUDENT');
    expect(list.map((t) => [t.title, t.research])).toEqual([
      ['Química', 'PENDING'],
      ['Biologia', 'PENDING'],
      ['Física', 'NONE'],
    ]);
    expect(list[0]!.researchedAt).not.toBeNull();
    expect(list[2]!.researchedAt).toBeNull();
  });

  it('salva material com fontes, lê o detalhe e não mostra o material na lista', async () => {
    const user = await newUser('material');
    const [topic] = await repository.create(
      user,
      'STUDENT',
      { importId: null, titles: ['Genética'], research: true },
      allow(true),
    );
    await repository.saveResearch(user, 'STUDENT', topic!.id, {
      research: 'READY',
      material: '## Aula (a.edu.br)\ntexto',
      sources: [{ title: 'Aula', url: 'https://a.edu.br/x' }],
    });
    const detail = await repository.get(user, 'STUDENT', topic!.id);
    expect(detail).toMatchObject({
      research: 'READY',
      material: '## Aula (a.edu.br)\ntexto',
      hasMaterial: true,
      sources: [{ title: 'Aula', url: 'https://a.edu.br/x' }],
    });
    expect(
      JSON.stringify(await repository.list(user, 'STUDENT')),
    ).not.toContain('texto');
  });

  it('o teto mensal de pesquisas é decidido dentro da transação', async () => {
    const user = await newUser('teto');
    const titles = Array.from({ length: 6 }, (_, i) => `Assunto ${i}`);
    await repository.create(
      user,
      'STUDENT',
      { importId: null, titles, research: true },
      allow(true),
    );
    await expect(
      repository.create(
        user,
        'STUDENT',
        { importId: null, titles: ['Mais um'], research: true },
        allow(true),
      ),
    ).rejects.toMatchObject({ code: 'RESEARCH_MONTHLY_LIMIT' });
    await expect(
      repository.create(
        user,
        'STUDENT',
        { importId: null, titles: ['Sem pesquisa'], research: false },
        allow(false),
      ),
    ).resolves.toHaveLength(1);
    expect(await repository.usage(user, 'STUDENT')).toEqual({
      existing: 7,
      researchThisMonth: 6,
      contentImportIds: [],
    });
  });

  it('a cota do mês só conta o mês civil de São Paulo: pesquisa de meses atrás não pesa', async () => {
    const user = await newUser('mes');
    await database.runAsUser(user, 'STUDENT', (client) =>
      client.query(
        `INSERT INTO learning.research_usage (user_id, created_at)
         SELECT $1, now() - interval '40 days' FROM generate_series(1, 6)`,
        [user],
      ),
    );
    expect((await repository.usage(user, 'STUDENT')).researchThisMonth).toBe(0);
    await expect(
      repository.create(
        user,
        'STUDENT',
        { importId: null, titles: ['Novo mês'], research: true },
        allow(true),
      ),
    ).resolves.toHaveLength(1);
    expect((await repository.usage(user, 'STUDENT')).researchThisMonth).toBe(1);
  });

  it('apagar o assunto não devolve a cota de pesquisa do mês', async () => {
    const user = await newUser('cota');
    const titles = Array.from({ length: 6 }, (_, i) => `Cota ${i}`);
    const made = await repository.create(
      user,
      'STUDENT',
      { importId: null, titles, research: true },
      allow(true),
    );
    for (const topic of made) {
      await repository.remove(user, 'STUDENT', topic.id);
    }
    expect(await repository.list(user, 'STUDENT')).toEqual([]);
    await expect(
      repository.create(
        user,
        'STUDENT',
        { importId: null, titles: ['Burlar'], research: true },
        allow(true),
      ),
    ).rejects.toMatchObject({ code: 'RESEARCH_MONTHLY_LIMIT' });
  });

  it('pré-requisitos só apontam para assuntos da própria conta e saem quando o assunto é apagado', async () => {
    const owner = await newUser('prereq');
    const other = await newUser('prereqx');
    const [a, b] = await repository.create(
      owner,
      'STUDENT',
      { importId: null, titles: ['A', 'B'], research: false },
      allow(false),
    );
    const [foreign] = await repository.create(
      other,
      'STUDENT',
      { importId: null, titles: ['Alheio'], research: false },
      allow(false),
    );
    await repository.savePrerequisites(
      owner,
      'STUDENT',
      new Map([[b!.id, [a!.id, foreign!.id, b!.id]]]),
    );
    expect(
      (await repository.get(owner, 'STUDENT', b!.id))!.prerequisiteIds,
    ).toEqual([a!.id]);
    expect(await repository.remove(owner, 'STUDENT', a!.id)).toBe(true);
    expect(
      (await repository.get(owner, 'STUDENT', b!.id))!.prerequisiteIds,
    ).toEqual([]);
    expect(await repository.remove(owner, 'STUDENT', a!.id)).toBe(false);
  });

  it('a conta só enxerga e apaga os próprios assuntos (RLS), e o ADMIN também não os lê', async () => {
    const owner = await newUser('dono2');
    const other = await newUser('outro2');
    const [topic] = await repository.create(
      owner,
      'STUDENT',
      { importId: null, titles: ['Privado'], research: false },
      allow(false),
    );
    expect(await repository.get(other, 'STUDENT', topic!.id)).toBeNull();
    expect(await repository.remove(other, 'STUDENT', topic!.id)).toBe(false);
    expect(await repository.list(randomUUID(), 'ADMIN')).toEqual([]);
  });

  it('grava e lê de volta o progresso da sessão (BR-PERSONAL-006)', async () => {
    const user = await newUser('sessao');
    const [topic] = await repository.create(
      user,
      'STUDENT',
      { importId: null, titles: ['Lógica'], research: false },
      allow(false),
    );
    expect((await repository.list(user, 'STUDENT'))[0]!.progress).toEqual({
      topicId: topic!.id,
      status: 'NOT_STARTED',
      mastery: 0,
      sessions: 0,
      reviewStage: 0,
      lastStudiedAt: null,
      nextReviewAt: null,
    });
    const progress = {
      topicId: topic!.id,
      status: 'LEARNING' as const,
      mastery: 0.61,
      sessions: 1,
      reviewStage: 1,
      lastStudiedAt: '2026-11-09T12:00:00.000Z',
      nextReviewAt: '2026-11-10T12:00:00.000Z',
    };
    await repository.updateProgress(user, 'STUDENT', topic!.id, () => progress);
    expect(
      (await repository.get(user, 'STUDENT', topic!.id))!.progress,
    ).toEqual(progress);
    // Outra conta não altera (RLS + dono): devolve null.
    const other = await newUser('sessaox');
    expect(
      await repository.updateProgress(other, 'STUDENT', topic!.id, (p) => p),
    ).toBeNull();
  });

  it('duas sessões ao mesmo tempo não se sobrescrevem', async () => {
    const user = await newUser('corrida');
    const [topic] = await repository.create(
      user,
      'STUDENT',
      { importId: null, titles: ['Corrida'], research: false },
      allow(false),
    );
    const bump = (p: { sessions: number }) =>
      ({ ...p, sessions: p.sessions + 1 }) as never;
    await Promise.all([
      repository.updateProgress(user, 'STUDENT', topic!.id, bump),
      repository.updateProgress(user, 'STUDENT', topic!.id, bump),
    ]);
    expect(
      (await repository.get(user, 'STUDENT', topic!.id))!.progress.sessions,
    ).toBe(2);
  });

  // Este bloco APAGA linhas de learning.research_budget (contador de todas as contas): só rode
  // em banco descartável, com ALLOW_RESEARCH_BUDGET_RESET=1. Nunca no banco compartilhado.
  describe.skipIf(process.env.ALLOW_RESEARCH_BUDGET_RESET !== '1')(
    'teto global mensal (todas as contas)',
    () => {
      const MONTH =
        "(date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo'))::date";
      const reset = () =>
        sequelize.query(
          `DELETE FROM learning.research_budget WHERE month = ${MONTH}`,
        );
      const budgeted = (limit: number) =>
        new PostgresPersonalTopicRepository(
          new RlsDatabaseContext(sequelize),
          limit,
        );
      const titles = (prefix: string, n: number) =>
        Array.from({ length: n }, (_, i) => `${prefix} ${i}`);

      beforeAll(reset);
      afterAll(reset);

      it('soma as contas, recusa quando passa do teto e não cria nada na recusa', async () => {
        await reset();
        const repo = budgeted(10);
        const [a, b, c] = [
          await newUser('tetoa'),
          await newUser('tetob'),
          await newUser('tetoc'),
        ];
        const ask = (user: string, n: number) =>
          repo.create(
            user,
            'STUDENT',
            { importId: null, titles: titles('G', n), research: true },
            allow(true),
          );
        await ask(a, 6);
        expect(await repo.researchBudgetLeft(a, 'STUDENT')).toBe(4);
        await ask(b, 4);
        expect(await repo.researchBudgetLeft(c, 'STUDENT')).toBe(0);
        await expect(ask(c, 1)).rejects.toMatchObject({
          code: 'RESEARCH_UNAVAILABLE',
        });
        // A recusa desfez tudo: nenhum assunto criado e o contador não andou.
        expect(await repository.list(c, 'STUDENT')).toEqual([]);
        expect(await repo.researchBudgetLeft(c, 'STUDENT')).toBe(0);
        // Sem pesquisa o teto global não se aplica.
        await expect(
          repo.create(
            c,
            'STUDENT',
            { importId: null, titles: ['Sem pesquisa'], research: false },
            allow(false),
          ),
        ).resolves.toHaveLength(1);
      });

      it('dois pedidos ao mesmo tempo não passam juntos do teto', async () => {
        await reset();
        const repo = budgeted(10);
        const [a, b] = [await newUser('corra'), await newUser('corrb')];
        const ask = (user: string) =>
          repo.create(
            user,
            'STUDENT',
            { importId: null, titles: titles('C', 6), research: true },
            allow(true),
          );
        const results = await Promise.allSettled([ask(a), ask(b)]);
        expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
        expect(await repo.researchBudgetLeft(a, 'STUDENT')).toBe(4);
      });

      it('o teto é do mês: consumo de outro mês não pesa; sem teto configurado a pergunta é null', async () => {
        await reset();
        await sequelize.query(
          `INSERT INTO learning.research_budget (month, used)
         VALUES (${MONTH} - interval '1 month', 999)
         ON CONFLICT (month) DO UPDATE SET used = 999`,
        );
        const user = await newUser('mes2');
        expect(await budgeted(10).researchBudgetLeft(user, 'STUDENT')).toBe(10);
        expect(await repository.researchBudgetLeft(user, 'STUDENT')).toBeNull();
        await sequelize.query(
          `DELETE FROM learning.research_budget WHERE month < ${MONTH}`,
        );
      });
    },
  );

  it('sai junto com a conta', async () => {
    const user = await newUser('apagar');
    const [topic] = await repository.create(
      user,
      'STUDENT',
      { importId: null, titles: ['Some'], research: false },
      allow(false),
    );
    await sequelize.query(
      'DELETE FROM identity.organizations WHERE created_by=$1',
      { bind: [user] },
    );
    await sequelize.query('DELETE FROM identity.users WHERE id=$1', {
      bind: [user],
    });
    users.splice(users.indexOf(user), 1);
    const [rows] = await sequelize.query(
      'SELECT 1 FROM learning.personal_topics WHERE id=$1',
      { bind: [topic!.id] },
    );
    expect(rows).toHaveLength(0);
  });

  // Como o app: como o próprio usuário, sob RLS (o papel do banco compartilhado não é privilegiado).
  const newImport = (user: string) =>
    database.runAsUser(user, 'STUDENT', async (client) => {
      const result = await client.query<{ id: string }>(
        "INSERT INTO learning.content_imports (user_id, kind) VALUES ($1, 'pdf') RETURNING id",
        [user],
      );
      return result.rows[0]!.id;
    });
  const researchRows = (user: string) =>
    database.runAsUser(user, 'STUDENT', async (client) => {
      const result = await client.query<{ n: string }>(
        'SELECT count(*) AS n FROM learning.research_usage WHERE user_id = $1',
        [user],
      );
      return Number(result.rows[0]!.n);
    });

  it('documento: lista com nome nulo e renomeia só o da própria conta', async () => {
    const user = await newUser('doc');
    const other = await newUser('outro');
    const doc = await newImport(user);
    await repository.create(
      user,
      'STUDENT',
      { importId: doc, titles: ['Redes'], research: false },
      allow(false),
    );
    expect(await repository.contents(user, 'STUDENT')).toEqual([
      { importId: doc, name: null },
    ]);
    expect((await repository.usage(user, 'STUDENT')).contentImportIds).toEqual([
      doc,
    ]);

    expect(await repository.renameContent(other, 'STUDENT', doc, 'x')).toBe(
      false,
    );
    expect(
      await repository.renameContent(user, 'STUDENT', doc, 'Plano IFPA'),
    ).toBe(true);
    expect((await repository.contents(user, 'STUDENT'))[0]!.name).toBe(
      'Plano IFPA',
    );
  });

  it('pesquisa que falhou devolve a cota do mês uma vez por pesquisa, sem apagar a linha', async () => {
    const user = await newUser('devolve');
    await repository.create(
      user,
      'STUDENT',
      { importId: null, titles: ['A', 'B'], research: true },
      allow(true),
    );
    expect((await repository.usage(user, 'STUDENT')).researchThisMonth).toBe(2);
    await repository.refundResearch(user, 'STUDENT', null);
    expect((await repository.usage(user, 'STUDENT')).researchThisMonth).toBe(1);
    await repository.refundResearch(user, 'STUDENT', null);
    await repository.refundResearch(user, 'STUDENT', null); // sem linha para devolver: não faz nada
    expect((await repository.usage(user, 'STUDENT')).researchThisMonth).toBe(0);
    expect(await researchRows(user)).toBe(2);
  });

  it('a devolução tem teto no mês: falha repetida não sai de graça para sempre', async () => {
    const user = await newUser('tetodevolve');
    await repository.create(
      user,
      'STUDENT',
      { importId: null, titles: ['A', 'B', 'C'], research: true },
      allow(true),
    );
    expect((await repository.usage(user, 'STUDENT')).researchThisMonth).toBe(3);
    await repository.refundResearch(user, 'STUDENT', 1);
    await repository.refundResearch(user, 'STUDENT', 1); // passou do teto: não devolve
    expect((await repository.usage(user, 'STUDENT')).researchThisMonth).toBe(2);
    await repository.refundResearch(user, 'STUDENT', null); // sem teto (ADMIN)
    expect((await repository.usage(user, 'STUDENT')).researchThisMonth).toBe(1);
  });

  it('tentar de novo: só o assunto da conta, gasta uma pesquisa e a segunda tentativa seguida é recusada', async () => {
    const user = await newUser('retry');
    const other = await newUser('retry2');
    const [topic] = await repository.create(
      user,
      'STUDENT',
      { importId: null, titles: ['Cloud'], research: true },
      allow(true),
    );
    await repository.saveResearch(user, 'STUDENT', topic!.id, {
      research: 'FAILED',
    });
    const mustBeFailed = (_usage: unknown, current: { research: string }) => {
      if (current.research !== 'FAILED') throw new Error('not failed');
    };
    expect(
      await repository.retryResearch(other, 'STUDENT', topic!.id, mustBeFailed),
    ).toBeNull();
    expect(
      await repository.retryResearch(user, 'STUDENT', topic!.id, mustBeFailed),
    ).toEqual({
      id: topic!.id,
      title: 'Cloud',
    });
    expect((await repository.usage(user, 'STUDENT')).researchThisMonth).toBe(2);
    await expect(
      repository.retryResearch(user, 'STUDENT', topic!.id, mustBeFailed),
    ).rejects.toThrow('not failed');
    expect(await researchRows(user)).toBe(2);
  });
});
