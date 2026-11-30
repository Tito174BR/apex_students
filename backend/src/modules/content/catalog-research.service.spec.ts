import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { QueuedJob } from '../../core/ports/job-queue.js';
import {
  CATALOG_RESEARCH_JOB,
  CatalogResearchService,
} from './catalog-research.service.js';

const admin = { id: 'u1', role: 'ADMIN' } as AuthAccount;
const reply = JSON.stringify({
  fonte: 'https://inventada.org/x',
  titulo: 'Edital TJ-PA',
  materias: [{ nome: 'Língua Portuguesa', topicos: ['Crase'] }],
});

function make(overrides: Record<string, unknown> = {}) {
  const jobs = {
    enqueue: vi.fn(async () => ({ id: 'j1' })),
    list: vi.fn(async () => [
      { id: 'j1', name: CATALOG_RESEARCH_JOB },
      { id: 'j2', name: 'AGENT_DOCUMENT_INDEX' },
    ]),
    get: vi.fn(),
    cancel: vi.fn(),
    claim: vi.fn(async (): Promise<unknown> => null),
    complete: vi.fn(async () => undefined),
    fail: vi.fn(async () => 'RETRY'),
  };
  const storage = {
    put: vi.fn(),
    get: vi.fn(async () => new Uint8Array([1])),
    remove: vi.fn(async () => undefined),
  };
  const imports = {
    submit: vi.fn(async () => ({ id: 'imp1', status: 'REVIEW' })),
  };
  const deps = {
    jobs,
    organizations: { list: vi.fn(async () => [{ id: 'org1' }]) },
    storage,
    imports,
    browser: {
      browse: vi.fn(async () => ({
        text: reply,
        sources: [{ url: 'https://tjpa.jus.br/edital', title: 'Edital' }],
      })),
    },
    ai: { chat: vi.fn(async () => ({ content: reply })) },
    extractor: {
      extractOutline: vi.fn(async () => [
        { text: 'CONTEÚDO PROGRAMÁTICO' },
        { text: 'Língua Portuguesa: crase' },
      ]),
    },
    ...overrides,
  };
  return {
    service: new CatalogResearchService(deps as never),
    jobs,
    storage,
    imports,
  };
}

const job = (payload: Record<string, unknown>) =>
  ({ id: 'j1', ownerUserId: 'u1', payload }) as unknown as QueuedJob;
const progress = vi.fn(async () => undefined);
const signal = new AbortController().signal;

describe('CatalogResearchService (BR-CONTENT-013)', () => {
  it('só revisor ou admin pede pesquisa; enfileira na organização da conta', async () => {
    const { service, jobs } = make();
    await expect(
      service.start({ id: 'u2', role: 'STUDENT' } as AuthAccount, {
        query: 'TJ-PA',
        goal: 'concurso',
      }),
    ).rejects.toThrow('reviewer or admin');
    await service.start(admin, { query: 'Técnico TJ-PA', goal: 'concurso' });
    expect(jobs.enqueue).toHaveBeenCalledWith(
      CATALOG_RESEARCH_JOB,
      expect.objectContaining({ fileKey: null, accountRole: 'ADMIN' }),
      expect.objectContaining({
        organizationId: 'org1',
        userId: 'u1',
        aggregateId: 'TECNICO_TJ_PA',
      }),
    );
  });

  it('PDF sem link de origem é recusado antes de ir ao storage', async () => {
    const { service, storage } = make();
    const file = {
      originalname: 'edital.pdf',
      size: 10,
      buffer: Buffer.from('x'),
    };
    await expect(
      service.start(admin, { query: 'TJ-PA', goal: 'concurso' }, file),
    ).rejects.toThrow('link');
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('lista só os jobs de pesquisa', async () => {
    const { service } = make();
    expect((await service.list(admin)).map((j) => j.id)).toEqual(['j1']);
  });

  it('pela web: fonte inventada vira a página visitada e a proposta vai para REVIEW', async () => {
    const { service, imports } = make();
    const result = await service.process(
      job({
        request: { query: 'Técnico TJ-PA', goal: 'concurso', url: null },
        accountRole: 'ADMIN',
        fileKey: null,
        filename: null,
      }),
      signal,
      progress,
    );
    const [account, proposal] = imports.submit.mock.calls[0] as unknown as [
      AuthAccount,
      { provenance: string; source: { url: string; authority: string } },
    ];
    expect(account).toMatchObject({ id: 'u1', role: 'ADMIN' });
    expect(proposal.provenance).toBe('AI_RESEARCH');
    expect(proposal.source).toMatchObject({
      url: 'https://tjpa.jus.br/edital',
      authority: 'UNKNOWN',
    });
    expect(result).toMatchObject({ importId: 'imp1', subjects: 1, topics: 1 });
  });

  it('pelo PDF: lê o storage, usa o link do admin como fonte e apaga o arquivo', async () => {
    const { service, imports, storage } = make();
    await service.process(
      job({
        request: {
          query: 'Técnico TJ-PA',
          goal: 'concurso',
          url: 'https://tjpa.jus.br/edital.pdf',
        },
        accountRole: 'ADMIN',
        fileKey: 'catalog-research/a.pdf',
        filename: 'edital.pdf',
      }),
      signal,
      progress,
    );
    const proposal = (imports.submit.mock.calls[0] as unknown[])[1] as {
      source: { url: string };
    };
    expect(proposal.source.url).toBe('https://tjpa.jus.br/edital.pdf');
    expect(storage.remove).toHaveBeenCalledWith('catalog-research/a.pdf');
  });

  it('sem chave do Groq a pesquisa falha com mensagem clara', async () => {
    const { service } = make({ browser: null });
    await expect(
      service.process(
        job({
          request: { query: 'Técnico TJ-PA', goal: 'concurso', url: null },
          accountRole: 'ADMIN',
          fileKey: null,
          filename: null,
        }),
        signal,
        progress,
      ),
    ).rejects.toThrow('GROQ_API_KEY ou FIRECRAWL_API_KEY');
  });

  it('pelo Firecrawl: várias consultas, sem repetir página, fica com a mais completa', async () => {
    const edital = {
      url: 'https://tjpa.jus.br/edital',
      title: 'Edital TJ-PA',
      text: 'CONTEÚDO PROGRAMÁTICO\nLíngua Portuguesa: crase',
    };
    const blog = {
      url: 'https://blog.org/dicas',
      title: 'Dicas',
      text: 'Português: crase, regência',
    };
    const researcher = {
      search: vi
        .fn()
        .mockRejectedValueOnce(new Error('firecrawl 503'))
        .mockResolvedValueOnce([
          { url: 'http://127.0.0.1/x', title: 'interna', text: 'Crase' },
          blog,
          edital,
        ])
        .mockResolvedValueOnce([{ ...edital, url: `${edital.url}/` }]),
    };
    const rich = JSON.stringify({
      materias: [
        {
          nome: 'Língua Portuguesa',
          topicos: [{ nome: 'Crase', subtopicos: ['Casos proibidos'] }],
        },
        { nome: 'Direito', topicos: ['Constituição'] },
      ],
    });
    const ai = {
      chat: vi.fn(
        async ({ messages }: { messages: { content: string }[] }) => ({
          content: messages[1]!.content.includes('CONTEÚDO PROGRAMÁTICO')
            ? rich
            : reply,
        }),
      ),
    };
    const { service, imports } = make({ browser: null, researcher, ai });
    const result = await service.process(
      job({
        request: { query: 'Técnico TJ-PA', goal: 'concurso', url: null },
        accountRole: 'ADMIN',
        fileKey: null,
        filename: null,
      }),
      signal,
      progress,
    );
    expect(researcher.search).toHaveBeenCalledTimes(3);
    // Página interna fica de fora; o edital repetido (barra final) é lido uma vez só.
    expect(ai.chat).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      source: 'https://tjpa.jus.br/edital',
      subjects: 2,
      topics: 2,
      subtopics: 1,
    });
    const [, proposal] = imports.submit.mock.calls[0] as unknown as [
      unknown,
      { provenance: string; source: { title: string } },
    ];
    expect(proposal.provenance).toBe('AI_RESEARCH');
    expect(proposal.source.title).toBe('Edital TJ-PA');
  });

  it('pelo Firecrawl: todas as consultas falhando, o erro aparece', async () => {
    const researcher = {
      search: vi.fn(async () => {
        throw new Error('firecrawl 503');
      }),
    };
    const { service } = make({ browser: null, researcher });
    await expect(
      service.process(
        job({
          request: { query: 'Técnico TJ-PA', goal: 'concurso', url: null },
          accountRole: 'ADMIN',
          fileKey: null,
          filename: null,
        }),
        signal,
        progress,
      ),
    ).rejects.toThrow('firecrawl 503');
  });

  it('lote: um job por item, cada um com a própria chave de idempotência', async () => {
    const { service, jobs } = make();
    const created = await service.startBatch(admin, {
      queries: ['Matemática', 'Física', 'matematica'],
      goal: 'livre',
    });
    expect(created).toHaveLength(2);
    const calls = jobs.enqueue.mock.calls as unknown as [
      string,
      unknown,
      { aggregateId: string; idempotencyKey: string },
    ][];
    expect(calls.map((c) => c[2].aggregateId)).toEqual([
      'MATEMATICA',
      'FISICA',
    ]);
    expect(new Set(calls.map((c) => c[2].idempotencyKey)).size).toBe(2);
    await expect(
      service.startBatch({ id: 'u2', role: 'STUDENT' } as AuthAccount, {
        queries: ['Matemática'],
        goal: 'livre',
      }),
    ).rejects.toThrow('reviewer or admin');
  });
});
