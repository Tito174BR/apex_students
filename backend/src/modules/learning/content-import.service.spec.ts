import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type {
  ContentImportPatch,
  ContentImportRecord,
  ContentImportRepository,
} from '../../core/ports/content-import-repository.js';
import { ExtractionRejected } from '../../infrastructure/ai/apex-rag.client.js';
import { ContentImportService } from './content-import.service.js';
import type { StudentLearningService } from './student-learning.service.js';

const account = { id: 'u1', role: 'STUDENT' } as AuthAccount;

function setup(
  options: {
    outline?: unknown;
    inProgress?: number;
    otherSuggestions?: number;
    addedByOthers?: string[];
    agentFiles?: unknown;
    subjects?: string[];
    notice?: 'AI_UNAVAILABLE' | 'AI_QUOTA' | null;
  } = {},
) {
  const records = new Map<string, ContentImportRecord>();
  const texts = new Map<string, string>();
  const repository: ContentImportRepository = {
    create: vi.fn(async (_u, _r, kind, check, source) => {
      check({ inProgress: options.inProgress ?? 0, startedToday: 0 });
      const now = new Date().toISOString();
      records.set('i1', {
        id: 'i1',
        kind,
        status: 'RECEBIDA',
        failureReason: null,
        headings: [],
        matched: [],
        unmatched: [],
        addedTopics: 0,
        addedTopicIds: [],
        appliedObjectiveId: null,
        agentDocumentId: source?.documentId ?? null,
        agentOrganizationId: source?.organizationId ?? null,
        analysisNotice: null,
        suggestedAt: null,
        createdAt: now,
        updatedAt: now,
      });
      return 'i1';
    }),
    update: vi.fn(async (_u, _r, id, patch: ContentImportPatch) => {
      const record = records.get(id)!;
      if (patch.sourceText !== undefined) texts.set(id, patch.sourceText);
      records.set(id, {
        ...record,
        ...patch,
        headings: patch.headings ? [...patch.headings] : record.headings,
        matched: patch.matched ? [...patch.matched] : record.matched,
        unmatched: patch.unmatched ? [...patch.unmatched] : record.unmatched,
        failureReason: patch.failureReason ?? record.failureReason,
        addedTopicIds: patch.addedTopicIds
          ? [...patch.addedTopicIds]
          : record.addedTopicIds,
        appliedObjectiveId:
          patch.appliedObjectiveId ?? record.appliedObjectiveId,
        updatedAt: new Date().toISOString(),
      });
    }),
    find: vi.fn(async (_u, _r, id) => records.get(id) ?? null),
    catalogTopics: vi.fn(async () => [
      { id: 't1', name: 'Funções', subject: 'Matemática' },
      { id: 't2', name: 'Trigonometria', subject: 'Matemática' },
      { id: 't3', name: 'Ética', subject: 'Filosofia' },
    ]),
    listMine: vi.fn(async () => [...records.values()]),
    suggest: vi.fn(async (_u, _r, id, check) => {
      const record = records.get(id);
      if (!record) return null;
      check(options.otherSuggestions ?? 0);
      const suggestedAt = record.suggestedAt ?? new Date().toISOString();
      records.set(id, { ...record, suggestedAt });
      return suggestedAt;
    }),
    withdrawSuggestion: vi.fn(async (_u, _r, id) => {
      const record = records.get(id);
      if (!record) return false;
      records.set(id, { ...record, suggestedAt: null });
      return true;
    }),
    erase: vi.fn(async (_u, _r, id) => {
      const record = records.get(id);
      if (!record) return false;
      records.set(id, {
        ...record,
        status: 'FALHOU',
        headings: [],
        matched: [],
        unmatched: [],
        addedTopicIds: [],
        suggestedAt: null,
      });
      return true;
    }),
    listByAgentDocument: vi.fn(async (_u, _r, documentId) =>
      [...records.values()].filter((r) => r.agentDocumentId === documentId),
    ),
    topicsAddedByOthers: vi.fn(async () => options.addedByOthers ?? []),
    sourceText: vi.fn(async (_u, _r, id) => texts.get(id) ?? null),
    gaps: vi.fn(),
    suggestions: vi.fn(),
  };
  // Trilha do objetivo o1: t1 fora, t2 e t9 escolhidos; chooseTopics muda a escolha.
  const selected = new Set(['t2', 't9']);
  const chooseTopics = vi.fn(async (_a: unknown, ids: string[]) => {
    selected.clear();
    for (const id of ids) selected.add(id);
    return {};
  });
  const learning = {
    topicChoices: vi.fn(async () => ({
      studentObjectiveId: 'o1',
      topics: ['t1', 't2', 't9'].map((id) => ({
        id,
        selected: selected.has(id),
      })),
    })),
    chooseTopics,
  } as unknown as StudentLearningService;
  const tasks: Promise<void>[] = [];
  const service = new ContentImportService(
    repository,
    learning,
    (options.outline ?? null) as never,
    (task) => void tasks.push(task()),
    (options.agentFiles ?? null) as never,
    options.subjects
      ? {
          read: vi.fn(async () => ({
            subjects: options.subjects!,
            notice: options.notice ?? null,
          })),
        }
      : null,
  );
  return { service, records, chooseTopics, tasks, selected, texts };
}

const md = (text: string, name = 'ementa.md') => ({
  originalname: name,
  size: Buffer.byteLength(text),
  buffer: Buffer.from(text),
});

describe('ContentImportService', () => {
  it('lê o Markdown em segundo plano e separa o que casou do que falta', async () => {
    const { service, records, tasks } = setup();
    await expect(
      service.start(
        account,
        md('# Funções\n## Trigonometria\n## Química orgânica'),
      ),
    ).resolves.toEqual({ id: 'i1', status: 'RECEBIDA' });
    await Promise.all(tasks);

    const result = await service.get(account, 'i1');
    expect(result.status).toBe('ANALISADA');
    expect(
      result.matched.map(({ topicId, inObjective }) => [topicId, inObjective]),
    ).toEqual([
      ['t1', true],
      ['t2', true],
    ]);
    expect(result.unmatched).toEqual(['Química orgânica']);
    expect(records.get('i1')!.headings).toEqual([
      'Funções',
      'Trigonometria',
      'Química orgânica',
    ]);
  });

  it('falha com orientação quando o arquivo não tem títulos', async () => {
    const { service, tasks } = setup();
    await service.start(account, md('só texto corrido, sem títulos'));
    await Promise.all(tasks);
    const result = await service.get(account, 'i1');
    expect(result.status).toBe('FALHOU');
    expect(result.failureReason).toContain('Capítulo, Módulo ou Unidade');
  });

  it('recusa PDF e DOCX quando a leitura não está configurada', async () => {
    const { service } = setup();
    await expect(
      service.start(account, md('x', 'ementa.pdf')),
    ).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });

  it('mostra ao aluno a recusa do leitor (PDF escaneado)', async () => {
    const outline = {
      extractOutline: vi
        .fn()
        .mockRejectedValue(
          new ExtractionRejected('Este PDF não tem texto (parece escaneado).'),
        ),
    };
    const { service, tasks } = setup({ outline });
    await service.start(account, md('%PDF', 'ementa.pdf'));
    await Promise.all(tasks);
    const result = await service.get(account, 'i1');
    expect(result.status).toBe('FALHOU');
    expect(result.failureReason).toContain('escaneado');
    expect(outline.extractOutline).toHaveBeenCalledWith(
      expect.objectContaining({ filename: 'ementa.pdf' }),
    );
  });

  it('não começa outra importação com uma em andamento (BR-IMPORT-002)', async () => {
    const { service } = setup({ inProgress: 1 });
    await expect(service.start(account, md('# A'))).rejects.toMatchObject({
      code: 'IMPORT_IN_PROGRESS',
    });
  });

  it('aplica somando à escolha atual só o que é do objetivo (BR-IMPORT-004)', async () => {
    const { service, tasks, chooseTopics } = setup();
    await service.start(account, md('# Funções\n# Trigonometria\n# Ética'));
    await Promise.all(tasks);

    const applied = await service.apply(account, 'i1');
    expect(chooseTopics).toHaveBeenCalledWith(
      account,
      expect.arrayContaining(['t1', 't2', 't9']),
      'o1',
    );
    expect(chooseTopics.mock.calls[0]![1]).toHaveLength(3);
    expect(applied).toMatchObject({ status: 'APLICADA', addedTopics: 1 });
    await expect(service.apply(account, 'i1')).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('aplica só os assuntos que o aluno deixou marcados', async () => {
    const { service, tasks, chooseTopics } = setup();
    await service.start(account, md('# Funções\n# Trigonometria'));
    await Promise.all(tasks);
    await expect(
      service.apply(account, 'i1', undefined, ['t9']),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    const applied = await service.apply(account, 'i1', undefined, ['t1']);
    expect(chooseTopics.mock.calls[0]![1]).toEqual(['t2', 't9', 't1']);
    expect(applied).toMatchObject({ status: 'APLICADA', addedTopics: 1 });
  });

  it('não aplica quando nada casou com o objetivo atual', async () => {
    const { service, tasks } = setup();
    await service.start(account, md('# Ética'));
    await Promise.all(tasks);
    await expect(service.apply(account, 'i1')).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('sugere ao catálogo só importação lida, mostra os títulos ao aluno e deixa retirar (BR-IMPORT-006)', async () => {
    const { service, tasks, records } = setup();
    await service.start(account, md('# Funções\n# Química orgânica'));
    await expect(service.suggest(account, 'i1')).rejects.toMatchObject({
      code: 'IMPORT_NOT_READY',
    });
    await Promise.all(tasks);
    const suggested = await service.suggest(account, 'i1');
    expect(suggested.suggestedAt).not.toBeNull();
    const { items } = await service.listMine(account);
    expect(items[0]).toMatchObject({
      titles: ['Funções', 'Química orgânica'],
      suggestedAt: suggested.suggestedAt,
    });
    await service.withdraw(account, 'i1');
    expect(records.get('i1')!.suggestedAt).toBeNull();
    await expect(service.withdraw(account, 'zz')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('recusa sugerir além do teto por conta e não marca nada (BR-IMPORT-006)', async () => {
    const { service, tasks, records } = setup({ otherSuggestions: 5 });
    await service.start(account, md('# Funções'));
    await Promise.all(tasks);
    await expect(service.suggest(account, 'i1')).rejects.toMatchObject({
      code: 'IMPORT_SUGGESTION_LIMIT',
    });
    expect(records.get('i1')!.suggestedAt).toBeNull();
  });

  it('apaga o conteúdo da importação terminada e não deixa apagar a que ainda está sendo lida (BR-IMPORT-007)', async () => {
    const { service, tasks, records } = setup();
    await service.start(account, md('# Funções\n# Química orgânica'));
    await expect(service.erase(account, 'i1')).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    await Promise.all(tasks);
    await service.suggest(account, 'i1');
    await service.erase(account, 'i1');
    expect(records.get('i1')).toMatchObject({
      status: 'FALHOU',
      headings: [],
      unmatched: [],
      suggestedAt: null,
    });
    await expect(service.apply(account, 'i1')).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    await expect(service.erase(account, 'zz')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('com a IA, usa os assuntos que ela leu do conteúdo em vez dos títulos (BR-IMPORT-009)', async () => {
    const { service, tasks, records } = setup({
      subjects: ['Funções', 'Química orgânica'],
    });
    await service.start(
      account,
      md('# Visão geral\nSemana 1: funções e química orgânica.\n# Cronograma'),
    );
    await Promise.all(tasks);
    expect(records.get('i1')).toMatchObject({
      status: 'ANALISADA',
      headings: ['Funções', 'Química orgânica'],
      unmatched: ['Química orgânica'],
    });
    expect(records.get('i1')!.matched.map((m) => m.topicId)).toEqual(['t1']);
  });

  it('sem resposta da IA, volta aos títulos do arquivo e guarda o motivo', async () => {
    const { service, tasks, records } = setup({
      subjects: [],
      notice: 'AI_UNAVAILABLE',
    });
    await service.start(account, md('# Funções\n# Trigonometria'));
    await Promise.all(tasks);
    expect(records.get('i1')).toMatchObject({
      headings: ['Funções', 'Trigonometria'],
      analysisNotice: 'AI_UNAVAILABLE',
    });
  });

  it('guarda o texto do arquivo e descarta assunto da IA sem apoio nele (BR-IMPORT-001/009)', async () => {
    const { service, tasks, records, texts } = setup({
      subjects: ['Funções afins', 'Termodinâmica'],
    });
    await service.start(account, md('# Funções\nFunções afins e gráfico.'));
    await Promise.all(tasks);
    expect(texts.get('i1')).toContain('Funções afins e gráfico.');
    expect(records.get('i1')!.headings).toEqual(['Funções afins']);
    await service.erase(account, 'i1').catch(() => undefined);
  });

  describe('apagar desfaz o que a importação trouxe (BR-IMPORT-007)', () => {
    it('aplicar guarda exatamente quais assuntos entraram e em qual objetivo', async () => {
      const { service, tasks, records } = setup();
      await service.start(account, md('# Funções\n# Trigonometria'));
      await Promise.all(tasks);
      await service.apply(account, 'i1');
      // t2 já estava na trilha: só t1 foi somado por esta importação.
      expect(records.get('i1')).toMatchObject({
        addedTopicIds: ['t1'],
        appliedObjectiveId: 'o1',
        addedTopics: 1,
      });
    });

    it('apagar tira da trilha só o que ela somou', async () => {
      const { service, tasks, selected } = setup();
      await service.start(account, md('# Funções\n# Trigonometria'));
      await Promise.all(tasks);
      await service.apply(account, 'i1');
      expect([...selected].sort()).toEqual(['t1', 't2', 't9']);
      await service.erase(account, 'i1');
      expect([...selected].sort()).toEqual(['t2', 't9']);
    });

    it('assunto que outra importação também somou fica na trilha', async () => {
      const { service, tasks, selected, chooseTopics } = setup({
        addedByOthers: ['t1'],
      });
      await service.start(account, md('# Funções'));
      await Promise.all(tasks);
      await service.apply(account, 'i1');
      chooseTopics.mockClear();
      await service.erase(account, 'i1');
      expect(selected.has('t1')).toBe(true);
      expect(chooseTopics).not.toHaveBeenCalled();
    });
  });

  describe('a partir de documento do Agent (BR-IMPORT-008)', () => {
    const org = { id: 'org1', role: 'MEMBER' } as never;
    const agentFiles = {
      readOwnFile: vi.fn(async () => ({
        filename: 'apostila.md',
        bytes: new TextEncoder().encode('# Funções\n# Química orgânica'),
      })),
    };

    it('lê o arquivo da biblioteca, liga ao documento e segue o mesmo fluxo', async () => {
      const { service, tasks } = setup({ agentFiles });
      await service.startFromAgentDocument(account, org, 'doc-1');
      await Promise.all(tasks);
      expect(agentFiles.readOwnFile).toHaveBeenCalledWith(
        account,
        org,
        'doc-1',
      );
      await expect(
        service.forAgentDocument(account, 'doc-1'),
      ).resolves.toMatchObject({
        id: 'i1',
        status: 'ANALISADA',
        agentDocumentId: 'doc-1',
        unmatched: ['Química orgânica'],
      });
      await expect(
        service.forAgentDocument(account, 'outro'),
      ).resolves.toBeNull();
    });

    it('excluir o documento apaga a importação dele e o que ela somou', async () => {
      const { service, tasks, records, selected } = setup({ agentFiles });
      await service.startFromAgentDocument(account, org, 'doc-1');
      await Promise.all(tasks);
      await service.apply(account, 'i1');
      await service.eraseForAgentDocument(account, 'doc-1');
      expect(records.get('i1')).toMatchObject({
        status: 'FALHOU',
        headings: [],
      });
      expect(selected.has('t1')).toBe(false);
    });

    it('sem a biblioteca configurada, responde indisponível', async () => {
      const { service } = setup();
      await expect(
        service.startFromAgentDocument(account, org, 'doc-1'),
      ).rejects.toMatchObject({
        code: 'UNAVAILABLE',
      });
    });
  });

  it('devolve os títulos na ordem do arquivo já enquanto lê, para a tela mostrar cada um', async () => {
    const { service, records } = setup();
    await service.start(account, md('# Funções\n# Química orgânica\n# Ética'));
    records.set('i1', {
      ...records.get('i1')!,
      status: 'LIDA',
      headings: ['Funções', 'Química orgânica', 'Ética'],
    });
    const lida = await service.get(account, 'i1');
    expect(lida).toMatchObject({
      status: 'LIDA',
      headings: 3,
      titles: ['Funções', 'Química orgânica', 'Ética'],
    });
  });
});
