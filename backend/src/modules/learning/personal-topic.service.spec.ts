import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type {
  ContentImportRecord,
  ContentImportRepository,
} from '../../core/ports/content-import-repository.js';
import type { PersonalTopicRepository } from '../../core/ports/personal-topic-repository.js';
import type { WebResearcher } from '../../core/ports/web-researcher.js';
import { PersonalTopicService } from './personal-topic.service.js';

const account = { id: 'u1', role: 'STUDENT', plan: 'free' } as AuthAccount;
const page = (url: string) => ({
  url,
  title: 'Aula',
  text: 'conteúdo útil '.repeat(30),
});
const progressOf = (topicId: string) => ({
  topicId,
  status: 'NOT_STARTED' as const,
  mastery: 0,
  sessions: 0,
  reviewStage: 0,
  lastStudiedAt: null,
  nextReviewAt: null,
});

function setup(
  options: {
    status?: ContentImportRecord['status'];
    unmatched?: string[];
    researcher?: WebResearcher | null;
    existing?: { id: string; title: string }[];
    plan?: string;
    allowed?: boolean;
    usedThisMonth?: number;
    budgetLeft?: number | null;
    research?: 'NONE' | 'FAILED' | 'READY';
    contentImportIds?: string[];
  } = {},
) {
  const rows = (options.existing ?? []).map((t, i) => ({
    ...t,
    importId: null,
    position: i,
    research: options.research ?? ('NONE' as 'NONE' | 'FAILED' | 'READY'),
    researchedAt: null,
    sources: [],
    prerequisiteIds: [],
    hasMaterial: false,
    progress: progressOf(t.id),
    createdAt: 'x',
  }));
  const appliedKeys = new Map<string, string>();
  const repository = {
    usage: vi.fn(async () => ({
      existing: rows.length,
      researchThisMonth: options.usedThisMonth ?? 0,
      contentImportIds: [],
    })),
    researchBudgetLeft: vi.fn(async () => options.budgetLeft ?? null),
    list: vi.fn(async () => rows),
    contents: vi.fn(async () => []),
    renameContent: vi.fn(async (_u, _r, importId: string) => importId === 'i1'),
    get: vi.fn(async () => null),
    create: vi.fn(async (_u, _r, input, check) => {
      check(
        {
          existing: rows.length,
          researchThisMonth: options.usedThisMonth ?? 0,
          contentImportIds: options.contentImportIds ?? [],
        },
        input.titles.length,
      );
      const made = input.titles.map((title: string, i: number) => ({
        id: `n${i}`,
        title,
      }));
      rows.push(
        ...made.map((m: { id: string; title: string }) => ({
          ...m,
          importId: null,
          position: 0,
          research: 'NONE' as const,
          researchedAt: null,
          sources: [],
          prerequisiteIds: [],
          hasMaterial: false,
          progress: progressOf(m.id),
          createdAt: 'x',
        })),
      );
      return made;
    }),
    retryResearch: vi.fn(async (_u, _r, id: string, check) => {
      const row = rows.find((t) => t.id === id);
      if (!row) return null;
      check(
        {
          existing: rows.length,
          researchThisMonth: options.usedThisMonth ?? 0,
          contentImportIds: [],
        },
        { research: row.research, researchedAt: row.researchedAt },
      );
      return { id: row.id, title: row.title };
    }),
    refundResearch: vi.fn(async () => {}),
    saveResearch: vi.fn(async () => {}),
    savePrerequisites: vi.fn(async () => {}),
    updateProgress: vi.fn(
      async (_u, _r, id: string, next, sessionKey?: string) => {
        const row = rows.find((t) => t.id === id);
        if (!row) return null;
        if (sessionKey && appliedKeys.get(id) === sessionKey)
          return row.progress;
        row.progress = next(row.progress);
        if (sessionKey) appliedKeys.set(id, sessionKey);
        return row.progress;
      },
    ),
    remove: vi.fn(async () => true),
  } satisfies PersonalTopicRepository;
  const imports = {
    find: vi.fn(async () => ({
      id: 'i1',
      status: options.status ?? 'ANALISADA',
      updatedAt: new Date().toISOString(),
      unmatched: options.unmatched ?? ['Química', 'Biologia'],
    })),
  } as unknown as ContentImportRepository;
  const chat = vi.fn(async () => ({
    model: 'm',
    content:
      options.plan ??
      '{"prerequisites":[{"topic":"Biologia","requires":["Química"]}]}',
    finishReason: 'stop',
    usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
  }));
  const usage = {
    status: vi.fn(async () => ({ allowed: options.allowed ?? true })),
    reserve: vi.fn(async () => ({ id: 1, before: { allowed: true } })),
    release: vi.fn(async () => undefined),
    record: vi.fn(async () => ({})),
  };
  const tasks: Promise<void>[] = [];
  const researcher =
    options.researcher === undefined
      ? ({
          search: vi.fn(async () => [page('https://a.edu.br/x')]),
        } as WebResearcher)
      : options.researcher;
  const service = new PersonalTopicService(
    repository,
    imports,
    researcher,
    { provider: { chat } as never, usage: usage as never },
    (task) => void tasks.push(task()),
  );
  return { service, repository, imports, chat, usage, tasks, researcher };
}

describe('PersonalTopicService conteúdos pessoais (BR-PERSONAL-008)', () => {
  it('recusa um segundo documento no plano Gratuito, sem pesquisar', async () => {
    const { service, repository } = setup({ contentImportIds: ['outro'] });
    await expect(
      service.personalize({ ...account, plan: 'free' }, 'i1', false),
    ).rejects.toMatchObject({ code: 'PERSONAL_CONTENT_LIMIT' });
    expect(repository.create).toHaveBeenCalledTimes(1);
  });

  it('aceita mais assuntos de um documento que já ocupa o espaço', async () => {
    const { service } = setup({ contentImportIds: ['i1'] });
    await expect(
      service.personalize({ ...account, plan: 'free' }, 'i1', false),
    ).resolves.toMatchObject({ created: 2 });
  });

  it('sem assunto novo a resposta é "nada para adicionar", não o limite', async () => {
    const { service } = setup({
      contentImportIds: ['outro'],
      unmatched: ['Química'],
      existing: [{ id: 'q', title: 'Química' }],
    });
    await expect(
      service.personalize({ ...account, plan: 'free' }, 'i1', false),
    ).rejects.toMatchObject({ code: 'PERSONAL_NOTHING_TO_ADD' });
  });

  it('o Pro cabe 2 documentos', async () => {
    const { service } = setup({ contentImportIds: ['outro'] });
    await expect(
      service.personalize({ ...account, plan: 'pro' }, 'i1', false),
    ).resolves.toMatchObject({ created: 2 });
  });

  it('renomeia com espaços normalizados e recusa nome vazio ou longo', async () => {
    const { service } = setup();
    await expect(
      service.renameContent(account, 'i1', '  Meu   plano  '),
    ).resolves.toEqual({ importId: 'i1', name: 'Meu plano' });
    for (const bad of ['   ', 'x'.repeat(61), 7])
      await expect(
        service.renameContent(account, 'i1', bad),
      ).rejects.toMatchObject({ code: 'PERSONAL_NAME_INVALID' });
    await expect(
      service.renameContent(account, 'zzz', 'Ok'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('PersonalTopicService.retryResearch', () => {
  const existing = [{ id: 'f1', title: 'Cloud e backup' }];

  it('refaz a pesquisa que falhou e grava o resultado', async () => {
    const { service, repository, tasks, researcher } = setup({
      existing,
      research: 'FAILED',
    });
    await expect(service.retryResearch(account, 'f1')).resolves.toEqual({
      id: 'f1',
      title: 'Cloud e backup',
    });
    await Promise.all(tasks);
    expect(researcher!.search).toHaveBeenCalledTimes(1);
    expect(repository.saveResearch).toHaveBeenCalledWith(
      'u1',
      'STUDENT',
      'f1',
      expect.objectContaining({ research: 'READY' }),
    );
  });

  it('recusa assunto que não falhou, sem pesquisar', async () => {
    const { service, researcher } = setup({ existing, research: 'READY' });
    await expect(service.retryResearch(account, 'f1')).rejects.toMatchObject({
      code: 'PERSONAL_NOT_READY',
    });
    expect(researcher!.search).not.toHaveBeenCalled();
  });

  it('recusa quando as pesquisas do mês acabaram', async () => {
    const { service } = setup({
      existing,
      research: 'FAILED',
      usedThisMonth: 100,
    });
    await expect(service.retryResearch(account, 'f1')).rejects.toMatchObject({
      code: 'RESEARCH_MONTHLY_LIMIT',
    });
  });

  it('assunto de outra conta é NOT_FOUND', async () => {
    const { service } = setup({ existing, research: 'FAILED' });
    await expect(service.retryResearch(account, 'x')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('PersonalTopicService.personalize', () => {
  it('cria os assuntos, pesquisa cada um e grava o material com a fonte', async () => {
    const { service, repository, tasks, researcher } = setup();
    const result = await service.personalize(account, 'i1', true);
    expect(result).toMatchObject({ created: 2 });
    await Promise.all(tasks);
    expect(researcher!.search).toHaveBeenCalledTimes(2);
    expect(repository.saveResearch).toHaveBeenCalledWith(
      'u1',
      'STUDENT',
      'n0',
      expect.objectContaining({
        research: 'READY',
        sources: [{ title: 'Aula', url: 'https://a.edu.br/x' }],
      }),
    );
  });

  it('marca NO_RESULT sem material aproveitável e FAILED quando a busca quebra', async () => {
    const empty = setup({ researcher: { search: vi.fn(async () => []) } });
    await empty.service.personalize(account, 'i1', true);
    await Promise.all(empty.tasks);
    expect(empty.repository.saveResearch).toHaveBeenCalledWith(
      'u1',
      'STUDENT',
      'n0',
      { research: 'NO_RESULT' },
    );

    const broken = setup({
      researcher: {
        search: vi.fn(async () => {
          throw new Error('402');
        }),
      },
    });
    await broken.service.personalize(account, 'i1', true);
    await Promise.all(broken.tasks);
    expect(broken.repository.saveResearch).toHaveBeenCalledWith(
      'u1',
      'STUDENT',
      'n0',
      { research: 'FAILED' },
    );
    // Falhou: devolve uma pesquisa por assunto (2); o que não falhou não devolve.
    expect(broken.repository.refundResearch).toHaveBeenCalledTimes(2);
    // O teto de devoluções do mês é o das pesquisas do plano (Gratuito: 2).
    expect(broken.repository.refundResearch).toHaveBeenCalledWith(
      'u1',
      'STUDENT',
      2,
    );
    expect(empty.repository.refundResearch).not.toHaveBeenCalled();
  });

  it('sem pesquisa não chama a web, mas ainda sugere a ordem pela IA (só com os títulos)', async () => {
    const { service, repository, tasks, researcher, chat, usage } = setup();
    await service.personalize(account, 'i1', false);
    await Promise.all(tasks);
    expect(researcher!.search).not.toHaveBeenCalled();
    expect(repository.saveResearch).not.toHaveBeenCalled();
    expect(
      (
        chat.mock.calls as unknown as [[{ messages: { content: string }[] }]]
      )[0][0].messages[1]!.content,
    ).toBe('- "Química"\n- "Biologia"');
    expect(usage.record).toHaveBeenCalledWith(
      account,
      expect.anything(),
      expect.objectContaining({ operation: 'learning.plan' }),
    );
    const saved = (
      repository.savePrerequisites.mock.calls[0] as unknown as [
        string,
        string,
        Map<string, string[]>,
      ]
    )[2];
    expect([...saved]).toEqual([['n1', ['n0']]]);
  });

  it('IA com cota esgotada, resposta ruim ou erro não derrubam nada', async () => {
    const noQuota = setup({ allowed: false });
    await noQuota.service.personalize(account, 'i1', false);
    await Promise.all(noQuota.tasks);
    expect(noQuota.chat).not.toHaveBeenCalled();

    const garbage = setup({ plan: 'não sei' });
    await garbage.service.personalize(account, 'i1', false);
    await Promise.all(garbage.tasks);
    expect(garbage.repository.savePrerequisites).toHaveBeenCalledWith(
      'u1',
      'STUDENT',
      new Map(),
    );
  });

  it('recusa importação não pronta, pesquisa indisponível e título que a conta já tem', async () => {
    await expect(
      setup({ status: 'RECEBIDA' }).service.personalize(account, 'i1', false),
    ).rejects.toMatchObject({ code: 'PERSONAL_NOT_READY' });
    await expect(
      setup({ researcher: null }).service.personalize(account, 'i1', true),
    ).rejects.toMatchObject({ code: 'RESEARCH_UNAVAILABLE' });
    await expect(
      setup({
        existing: [
          { id: 'e1', title: 'química' },
          { id: 'e2', title: 'BIOLOGIA' },
        ],
      }).service.personalize(account, 'i1', false),
    ).rejects.toMatchObject({ code: 'PERSONAL_NOTHING_TO_ADD' });
  });

  it('lista com os pré-requisitos por título e pesquisa parada vira falha', async () => {
    const { service, repository } = setup();
    (repository.list as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        id: 'a',
        title: 'Química',
        importId: null,
        position: 0,
        research: 'PENDING',
        researchedAt: '2020-01-01T00:00:00Z',
        sources: [],
        prerequisiteIds: [],
        hasMaterial: false,
        progress: progressOf('a'),
        createdAt: 'x',
      },
      {
        id: 'b',
        title: 'Biologia',
        importId: null,
        position: 1,
        research: 'NONE',
        researchedAt: null,
        sources: [],
        prerequisiteIds: ['a', 'zz'],
        hasMaterial: false,
        progress: progressOf('b'),
        createdAt: 'x',
      },
    ]);
    const { items, researchAvailable } = await service.list(account);
    expect(researchAvailable).toBe(true);
    expect(items[0]!.research).toBe('FAILED');
    expect(items[1]!.prerequisites).toEqual([{ id: 'a', title: 'Química' }]);
  });

  it('sessão só com autoavaliação: grava o progresso, marca a revisão e nunca chega a Dominado (BR-PERSONAL-006)', async () => {
    const { service } = setup({
      existing: [{ id: 'a', title: 'Química' }],
    });
    let item = await service.study(account, 'a', { confidence: 4 });
    expect(item).toMatchObject({
      status: 'LEARNING',
      sessions: 1,
      reviewDue: false,
    });
    expect(item.nextReviewAt).not.toBeNull();
    // Sessões seguintes partem do progresso gravado.
    for (let i = 0; i < 6; i++)
      item = await service.study(account, 'a', { confidence: 4 });
    expect(item.sessions).toBe(7);
    expect(item.status).toBe('REVIEWING');
    await expect(
      service.study(account, 'zz', { confidence: 2 }),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('com o placar das questões pode chegar a Dominado, sem rank (BR-PERSONAL-006)', async () => {
    const { service } = setup({ existing: [{ id: 'a', title: 'Química' }] });
    let item = await service.study(account, 'a', {
      confidence: 4,
      correct: 10,
      total: 10,
    });
    for (let i = 0; i < 4; i++)
      item = await service.study(account, 'a', {
        confidence: 4,
        correct: 10,
        total: 10,
      });
    expect(item.status).toBe('MASTERED');
  });

  it('a mesma sessão enviada duas vezes conta uma só', async () => {
    const { service } = setup({ existing: [{ id: 'a', title: 'Química' }] });
    const key = '00000000-0000-4000-8000-0000000000aa';
    await service.study(account, 'a', {
      confidence: 3,
      correct: 4,
      total: 5,
      sessionKey: key,
    });
    const again = await service.study(account, 'a', {
      confidence: 3,
      correct: 4,
      total: 5,
      sessionKey: key,
    });
    expect(again.sessions).toBe(1);
  });

  it('ADMIN pesquisa além do teto do plano e a lista mostra sem limite (BR-PERSONAL-003)', async () => {
    const admin = { ...account, role: 'ADMIN' as const, plan: 'free' as const };
    await expect(
      setup({ usedThisMonth: 50 }).service.personalize(
        admin as never,
        'i1',
        true,
      ),
    ).resolves.toBeDefined();
    const { researchLimit, researchLeft } = await setup({
      usedThisMonth: 50,
    }).service.list(admin as never);
    expect(researchLimit).toBeNull();
    expect(researchLeft).toBeNull();
  });

  it('o teto mensal de pesquisas é do plano: o mesmo pedido passa no Pro e é recusado no Gratuito (BR-PERSONAL-003)', async () => {
    // 1 pesquisa já usada no mês + 2 títulos novos = 3: acima dos 2 do Gratuito, dentro dos 5 do Pro.
    await expect(
      setup({ usedThisMonth: 1 }).service.personalize(account, 'i1', true),
    ).rejects.toMatchObject({ code: 'RESEARCH_MONTHLY_LIMIT' });
    const pro = setup({ usedThisMonth: 1 });
    await expect(
      pro.service.personalize({ ...account, plan: 'pro' }, 'i1', true),
    ).resolves.toMatchObject({ created: 2 });
    // Sem pesquisa, o teto de pesquisas não se aplica.
    await expect(
      setup({ usedThisMonth: 2 }).service.personalize(account, 'i1', false),
    ).resolves.toMatchObject({ created: 2 });
  });

  it('a lista diz quantas pesquisas restam no mês pelo plano da conta', async () => {
    const { service } = setup({ usedThisMonth: 1 });
    expect(await service.list(account)).toMatchObject({
      researchLimit: 2,
      researchLeft: 1,
    });
    expect(await service.list({ ...account, plan: 'apex' })).toMatchObject({
      researchLimit: 10,
      researchLeft: 9,
    });
    expect(
      await setup({ usedThisMonth: 9 }).service.list(account),
    ).toMatchObject({ researchLeft: 0 });
  });

  it('o teto global do mês limita o que resta e desliga a pesquisa quando acaba', async () => {
    const wide = { usedThisMonth: 0 };
    // O plano Gratuito permite 2, mas só resta 1 no teto de todas as contas.
    expect(
      await setup({ ...wide, budgetLeft: 1 }).service.list(account),
    ).toMatchObject({ researchAvailable: true, researchLeft: 1 });
    // Teto global folgado: vale o do plano.
    expect(
      await setup({ ...wide, budgetLeft: 500 }).service.list(account),
    ).toMatchObject({ researchAvailable: true, researchLeft: 2 });
    // Acabou para todos: a tela trava a opção.
    expect(
      await setup({ ...wide, budgetLeft: 0 }).service.list(account),
    ).toMatchObject({
      researchAvailable: false,
      researchLeft: 0,
      researchPaused: true,
    });
    // Sem pesquisa configurada não é pausa: é indisponível.
    expect(
      await setup({ ...wide, budgetLeft: 0, researcher: null }).service.list(
        account,
      ),
    ).toMatchObject({ researchAvailable: false, researchPaused: false });
    // Sem teto configurado nada muda.
    expect(await setup(wide).service.list(account)).toMatchObject({
      researchAvailable: true,
      researchLeft: 2,
    });
  });
});
