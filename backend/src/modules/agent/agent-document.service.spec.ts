import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { OrganizationMembership } from '../../core/ports/organization-repository.js';
import type { AgentDocumentRepository } from '../../core/ports/agent-document-repository.js';
import type { ObjectStorage } from '../../core/ports/object-storage.js';
import type { ApexRagClient } from '../../infrastructure/ai/apex-rag.client.js';
import { AgentDocumentService } from './agent-document.service.js';
import {
  DocumentFileMissingError,
  DuplicateDocumentError,
} from './system-error.js';
import type { WebContentExtractor } from '../../core/ports/web-content-extractor.js';
import type { JobQueue } from '../../core/ports/job-queue.js';
import type { DocumentSplitter } from '../../core/ports/document-splitter.js';
import { RagRequestError } from '../../infrastructure/ai/apex-rag.client.js';
import { ragPartId } from '../../core/content/agent-document-parts.js';

const account = {
  id: '00000000-0000-4000-8000-000000000001',
  role: 'STUDENT',
} as AuthAccount;
const org = {
  id: '00000000-0000-4000-8000-000000000002',
  name: 'A',
  slug: 'a',
  role: 'MEMBER',
} as OrganizationMembership;

describe('AgentDocumentService', () => {
  it('stores the artifact and enqueues tenant-scoped indexing', async () => {
    const put = vi.fn().mockResolvedValue({});
    const get = vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3]));
    const created = (input: Record<string, unknown>) => ({
      ...input,
      ragDocumentId: null,
      ragPartIds: [],
      indexStatus: 'PENDING',
      indexError: null,
      ownerUserId: account.id,
      reviewStatus:
        input.visibility === 'ORGANIZATION' ? 'PENDING' : 'NOT_REQUIRED',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    let document: ReturnType<typeof created> | null = null;
    const repository = {
      create: vi.fn(async (input) => (document = created(input))),
      find: vi.fn(async () => document),
      findByContentHash: vi.fn().mockResolvedValue(null),
      setIndexStatus: vi.fn(async (input) => {
        if (document) document = { ...document, indexStatus: input.status };
      }),
    } as unknown as AgentDocumentRepository;
    const ingest = vi.fn().mockResolvedValue({ status: 'indexed' });
    const enqueue = vi.fn().mockResolvedValue({ id: 'job-1' });
    const service = new AgentDocumentService(
      repository,
      { put, get, remove: vi.fn() } as unknown as ObjectStorage,
      { ingest } as unknown as ApexRagClient,
      null,
      { enqueue } as unknown as JobQueue,
    );
    await service.upload(
      account,
      org,
      '00000000-0000-4000-8000-000000000003',
      {
        originalname: 'material.md',
        mimetype: 'text/markdown',
        size: 3,
        buffer: Buffer.from('abc'),
      },
      'PRIVATE',
    );
    expect(put.mock.calls[0]?.[0]).toMatch(
      new RegExp(`^agent-documents/${org.id}/[0-9a-f-]{36}/material.md$`),
    );
    expect(ingest).not.toHaveBeenCalled();
    expect(enqueue).toHaveBeenCalledWith(
      'AGENT_DOCUMENT_INDEX',
      expect.objectContaining({ documentId: expect.any(String) }),
      expect.objectContaining({
        organizationId: org.id,
        userId: account.id,
        queueName: 'rag',
      }),
    );
    expect(repository.setIndexStatus).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'PENDING' }),
    );
  });

  // Regressão: falha ao ler o storage deixava o documento em PENDING para sempre
  // (job morto e a tela só oferece Reindexar para FAILED).
  it.each([
    [
      'storage indisponível',
      vi.fn().mockRejectedValue(new Error('UnknownError')),
    ],
    ['objeto ausente', vi.fn().mockResolvedValue(null)],
  ])('marca FAILED quando a leitura falha: %s', async (_, get) => {
    const document = {
      id: '00000000-0000-4000-8000-000000000009',
      storageKey: 'agent-documents/x/y/a.pdf',
      visibility: 'PRIVATE',
      reviewStatus: 'NOT_REQUIRED',
      indexStatus: 'PENDING',
      ownerUserId: account.id,
    };
    const repository = {
      find: vi.fn().mockResolvedValue(document),
      setIndexStatus: vi.fn().mockResolvedValue(undefined),
    } as unknown as AgentDocumentRepository;
    const ingest = vi.fn();
    const service = new AgentDocumentService(
      repository,
      { get } as unknown as ObjectStorage,
      { ingest } as unknown as ApexRagClient,
    );
    await expect(
      service.processIndexJob(
        org.id,
        account.id,
        {
          documentId: document.id,
          sessionId: '00000000-0000-4000-8000-000000000003',
          accountRole: 'STUDENT',
          organizationRole: 'MEMBER',
        },
        new AbortController().signal,
        vi.fn().mockResolvedValue(undefined),
      ),
    ).rejects.toThrow();
    expect(ingest).not.toHaveBeenCalled();
    expect(repository.setIndexStatus).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: document.id, status: 'FAILED' }),
    );
  });

  it('arquivo que não está no armazenamento: relê uma vez e falha com mensagem que diz o que fazer', async () => {
    const get = vi.fn().mockResolvedValue(null);
    const document = {
      id: '00000000-0000-4000-8000-000000000009',
      storageKey: 'agent-documents/x/y/a.pdf',
      visibility: 'PRIVATE',
      reviewStatus: 'NOT_REQUIRED',
      indexStatus: 'PENDING',
      ownerUserId: account.id,
    };
    const repository = {
      find: vi.fn().mockResolvedValue(document),
      setIndexStatus: vi.fn().mockResolvedValue(undefined),
    } as unknown as AgentDocumentRepository;
    const service = new AgentDocumentService(
      repository,
      { get } as unknown as ObjectStorage,
      { ingest: vi.fn() } as unknown as ApexRagClient,
    );
    await expect(
      service.processIndexJob(
        org.id,
        account.id,
        {
          documentId: document.id,
          sessionId: '00000000-0000-4000-8000-000000000003',
          accountRole: 'STUDENT',
          organizationRole: 'MEMBER',
        },
        new AbortController().signal,
        vi.fn().mockResolvedValue(undefined),
      ),
    ).rejects.toThrow('Envie o documento de novo');
    expect(get).toHaveBeenCalledTimes(2);
  });

  describe('documento grande dividido em partes (BR-CONTENT-009)', () => {
    const id = '00000000-0000-4000-8000-000000000009';
    function run(
      ingest: ReturnType<typeof vi.fn>,
      split: DocumentSplitter['split'] | null,
      ragPartIds: string[] = [],
    ) {
      const document = {
        id,
        storageKey: 'agent-documents/x/y/a.pdf',
        filename: 'a.pdf',
        contentType: 'application/pdf',
        visibility: 'PRIVATE',
        reviewStatus: 'NOT_REQUIRED',
        indexStatus: 'PENDING',
        ownerUserId: account.id,
        ragPartIds,
      };
      const repository = {
        find: vi.fn().mockResolvedValue(document),
        setIndexStatus: vi.fn().mockResolvedValue(undefined),
      } as unknown as AgentDocumentRepository;
      const remove = vi.fn().mockResolvedValue(undefined);
      const service = new AgentDocumentService(
        repository,
        {
          get: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3, 4])),
        } as unknown as ObjectStorage,
        { ingest, remove } as unknown as ApexRagClient,
        null,
        null,
        split ? { split } : null,
      );
      const result = service.processIndexJob(
        org.id,
        account.id,
        {
          documentId: id,
          sessionId: '00000000-0000-4000-8000-000000000003',
          accountRole: 'STUDENT',
          organizationRole: 'MEMBER',
        },
        new AbortController().signal,
        vi.fn().mockResolvedValue(undefined),
      );
      return { result, repository, remove };
    }
    const halves = vi.fn(
      async (bytes: Uint8Array) =>
        [bytes.subarray(0, 2), bytes.subarray(2)] as [Uint8Array, Uint8Array],
    );

    it('413 divide o arquivo, indexa cada metade e remove partes antigas', async () => {
      const ingest = vi
        .fn()
        .mockRejectedValueOnce(new RagRequestError(413))
        .mockResolvedValue({});
      const stale = ragPartId(id, 2);
      const { result, repository, remove } = run(ingest, halves, [
        id,
        ragPartId(id, 1),
        stale,
      ]);
      await expect(result).resolves.toMatchObject({ parts: 2 });
      expect(ingest).toHaveBeenCalledTimes(3);
      expect(repository.setIndexStatus).toHaveBeenLastCalledWith(
        expect.objectContaining({
          status: 'READY',
          ragPartIds: [id, ragPartId(id, 1)],
        }),
      );
      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove.mock.calls[0]?.[1]).toBe(stale);
    });

    it('413 sem como dividir marca FAILED com motivo claro', async () => {
      const ingest = vi.fn().mockRejectedValue(new RagRequestError(413));
      const { result, repository } = run(ingest, async () => null);
      await expect(result).rejects.toThrow(/não foi possível dividi-lo/);
      expect(repository.setIndexStatus).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'FAILED' }),
      );
    });

    it('metade sem texto (422) é pulada e as demais ficam indexadas', async () => {
      const ingest = vi
        .fn()
        .mockRejectedValueOnce(new RagRequestError(413))
        .mockRejectedValueOnce(new RagRequestError(422))
        .mockResolvedValue({});
      const { result, repository } = run(ingest, halves);
      await expect(result).resolves.toMatchObject({ parts: 1 });
      expect(repository.setIndexStatus).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'READY', ragPartIds: [id] }),
      );
    });
  });

  it('o mesmo arquivo enviado de novo vira erro claro e não deixa objeto órfão no armazenamento', async () => {
    const put = vi.fn().mockResolvedValue({});
    const remove = vi.fn().mockResolvedValue(undefined);
    const duplicate = Object.assign(
      new Error(
        'duplicate key value violates unique constraint "documents_organization_id_content_hash_key"',
      ),
      {
        code: '23505',
        constraint: 'documents_organization_id_content_hash_key',
      },
    );
    const service = new AgentDocumentService(
      {
        findByContentHash: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockRejectedValue(duplicate),
      } as unknown as AgentDocumentRepository,
      { put, get: vi.fn(), remove } as unknown as ObjectStorage,
      null,
    );
    const failure = await service
      .upload(
        account,
        org,
        '00000000-0000-4000-8000-000000000003',
        {
          originalname: 'plano.pdf',
          mimetype: 'application/pdf',
          size: 3,
          buffer: Buffer.from('abc'),
        },
        'PRIVATE',
      )
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(DuplicateDocumentError);
    expect((failure as Error).message).not.toContain('constraint');
    expect(remove).toHaveBeenCalledWith(put.mock.calls[0]?.[0]);
  });

  describe('prévia do documento (BR-CONTENT-010)', () => {
    const stored = (over: Record<string, unknown> = {}) => ({
      id: 'd1',
      filename: 'apostila.md',
      storageKey: 'k',
      visibility: 'PRIVATE',
      reviewStatus: 'NOT_REQUIRED',
      ownerUserId: account.id,
      ...over,
    });
    const build = (
      document: unknown,
      bytes: Uint8Array | null,
      extract = vi.fn(),
    ) =>
      new AgentDocumentService(
        {
          find: vi.fn().mockResolvedValue(document),
        } as unknown as AgentDocumentRepository,
        { get: vi.fn().mockResolvedValue(bytes) } as unknown as ObjectStorage,
        { extractOutline: extract } as unknown as ApexRagClient,
      );

    it('markdown é lido direto do arquivo, sem RAG', async () => {
      const extract = vi.fn();
      const service = build(
        stored(),
        Buffer.from('# Funções afins\nDefinição e gráfico.'),
        extract,
      );
      await expect(service.preview(account, org, 'd1')).resolves.toEqual({
        supported: true,
        sections: [{ title: 'Funções afins', items: ['Definição e gráfico.'] }],
      });
      expect(extract).not.toHaveBeenCalled();
    });

    it('pdf passa pelo /extract do RAG', async () => {
      const extract = vi.fn().mockResolvedValue([
        { text: 'Capítulo 1 Matrizes', level: null },
        { text: 'Uma matriz é uma tabela.', level: null },
      ]);
      const service = build(
        stored({ filename: 'a.pdf' }),
        new Uint8Array([1]),
        extract,
      );
      const preview = await service.preview(account, org, 'd1');
      expect(preview.sections).toEqual([
        { title: 'Matrizes', items: ['Uma matriz é uma tabela.'] },
      ]);
      expect(extract).toHaveBeenCalledWith({
        filename: 'a.pdf',
        bytes: new Uint8Array([1]),
      });
    });

    it('documento compartilhado pendente de outra pessoa não é lido por MEMBER', async () => {
      const get = vi.fn();
      const service = new AgentDocumentService(
        {
          find: vi.fn().mockResolvedValue(
            stored({
              visibility: 'ORGANIZATION',
              reviewStatus: 'PENDING',
              ownerUserId: 'outro',
            }),
          ),
        } as unknown as AgentDocumentRepository,
        { get } as unknown as ObjectStorage,
        null,
      );
      await expect(service.preview(account, org, 'd1')).rejects.toThrow(
        'document not found',
      );
      expect(get).not.toHaveBeenCalled();
    });

    it('registro sem arquivo no storage avisa que o original sumiu (não "document not found")', async () => {
      const service = build(stored(), null);
      await expect(service.preview(account, org, 'd1')).rejects.toBeInstanceOf(
        DocumentFileMissingError,
      );
    });

    it('arquivo de código não tem prévia e não lê o storage', async () => {
      const service = build(stored({ filename: 'main.ts' }), null);
      await expect(service.preview(account, org, 'd1')).resolves.toEqual({
        supported: false,
        sections: [],
      });
    });
  });

  describe('ligação com a importação para a trilha (BR-IMPORT-008)', () => {
    const doc = (ownerUserId = account.id) => ({
      id: 'd1',
      filename: 'a.md',
      storageKey: 'k',
      visibility: 'PRIVATE',
      reviewStatus: 'NOT_REQUIRED',
      ownerUserId,
      ragDocumentId: null,
      ragPartIds: [],
    });

    it('lê o arquivo só para o dono', async () => {
      const get = vi.fn().mockResolvedValue(new Uint8Array([7]));
      const build = (owner: string) =>
        new AgentDocumentService(
          {
            find: vi.fn().mockResolvedValue(doc(owner)),
          } as unknown as AgentDocumentRepository,
          { get } as unknown as ObjectStorage,
          null,
        );
      await expect(
        build(account.id).readOwnFile(account, org, 'd1'),
      ).resolves.toEqual({
        filename: 'a.md',
        bytes: new Uint8Array([7]),
      });
      await expect(
        build('outra').readOwnFile(account, org, 'd1'),
      ).rejects.toThrow('document not found');
      expect(get).toHaveBeenCalledTimes(1);
    });

    it('excluir chama o gancho antes; se ele falhar, nada é apagado', async () => {
      const remove = vi.fn().mockResolvedValue(true);
      const storageRemove = vi.fn();
      const service = new AgentDocumentService(
        {
          find: vi.fn().mockResolvedValue(doc()),
          remove,
        } as unknown as AgentDocumentRepository,
        { remove: storageRemove } as unknown as ObjectStorage,
        { remove: vi.fn() } as unknown as ApexRagClient,
      );
      const hook = vi
        .fn()
        .mockRejectedValueOnce(
          new Error('Espere a leitura terminar para apagar.'),
        );
      service.onRemove(hook);
      await expect(service.remove(account, org, 's', 'd1')).rejects.toThrow(
        'Espere',
      );
      expect(remove).not.toHaveBeenCalled();
      expect(storageRemove).not.toHaveBeenCalled();
      await expect(service.remove(account, org, 's', 'd1')).resolves.toBe(true);
      expect(hook).toHaveBeenLastCalledWith(account, 'd1');
    });
  });

  it('does not allow VIEWER upload', async () => {
    const service = new AgentDocumentService(null, null, null);
    await expect(
      service.upload(
        account,
        { ...org, role: 'VIEWER' },
        'session',
        undefined,
        'PRIVATE',
      ),
    ).rejects.toThrow('VIEWER');
  });

  it('runs Content Discovery and RAG inside the worker path', async () => {
    const bytes = Buffer.from('# Edital\n\nConteúdo programático', 'utf8');
    const put = vi.fn().mockResolvedValue({});
    const created = (input: Record<string, unknown>) => ({
      ...input,
      ragDocumentId: null,
      ragPartIds: [],
      indexStatus: 'PENDING',
      indexError: null,
      ownerUserId: account.id,
      reviewStatus:
        input.visibility === 'ORGANIZATION' ? 'PENDING' : 'NOT_REQUIRED',
      sourceUrl: input.sourceUrl ?? null,
      extractionProvider: input.extractionProvider ?? null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    let document: ReturnType<typeof created> | null = null;
    const repository = {
      create: vi.fn(async (input) => (document = created(input))),
      find: vi.fn(async () => document),
      findByContentHash: vi.fn().mockResolvedValue(null),
      setIndexStatus: vi.fn(async (input) => {
        if (document) document = { ...document, indexStatus: input.status };
      }),
    } as unknown as AgentDocumentRepository;
    const extractor = {
      extract: vi.fn().mockResolvedValue({
        url: 'https://example.com/edital.pdf',
        title: 'Edital 2026',
        markdown: bytes.toString('utf8'),
        contentType: 'application/pdf',
      }),
    } as WebContentExtractor;
    const service = new AgentDocumentService(
      repository,
      {
        put,
        get: vi.fn().mockResolvedValue(bytes),
      } as unknown as ObjectStorage,
      { ingest: vi.fn().mockResolvedValue({}) } as unknown as ApexRagClient,
      extractor,
      {
        enqueue: vi.fn().mockResolvedValue({ id: 'job-1' }),
      } as unknown as JobQueue,
    );

    await service.processDiscoveryJob(
      org.id,
      account.id,
      {
        url: 'https://example.com/edital.pdf',
        visibility: 'ORGANIZATION',
        sessionId: '00000000-0000-4000-8000-000000000003',
        accountRole: 'STUDENT',
        organizationRole: 'MEMBER',
      },
      new AbortController().signal,
      vi.fn().mockResolvedValue(undefined),
    );

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: org.id,
        sourceUrl: 'https://example.com/edital.pdf',
        extractionProvider: 'FIRECRAWL',
        visibility: 'ORGANIZATION',
      }),
    );
    expect(put).toHaveBeenCalledWith(
      expect.stringMatching(/\/Edital-2026\.md$/),
      bytes,
      'text/markdown',
    );
    // Compartilhado aguarda revisão humana antes do índice (BR-CONTENT-008).
    expect(repository.setIndexStatus).not.toHaveBeenCalledWith(
      expect.objectContaining({ status: 'INDEXING' }),
    );
  });

  describe('revisão de documento compartilhado (BR-CONTENT-008)', () => {
    const uploader = '00000000-0000-4000-8000-000000000009';
    const admin = { ...org, role: 'ADMIN' } as OrganizationMembership;
    const sessionId = '00000000-0000-4000-8000-000000000003';
    function setup(overrides: Record<string, unknown> = {}) {
      let document = {
        id: '00000000-0000-4000-8000-0000000000d1',
        visibility: 'ORGANIZATION',
        reviewStatus: 'PENDING',
        indexStatus: 'PENDING',
        ownerUserId: uploader,
        ragPartIds: [] as string[],
        ...overrides,
      };
      const repository = {
        find: vi.fn(async () => document),
        list: vi.fn(),
        review: vi.fn(async (input) => {
          document = { ...document, reviewStatus: input.decision };
          return true;
        }),
        setIndexStatus: vi.fn(async (input) => {
          document = { ...document, indexStatus: input.status };
        }),
      };
      const rag = {
        remove: vi.fn(),
        call: vi.fn().mockResolvedValue({ sources: [] }),
      };
      const enqueue = vi.fn().mockResolvedValue({ id: 'job-1' });
      const service = new AgentDocumentService(
        repository as unknown as AgentDocumentRepository,
        {} as ObjectStorage,
        rag as unknown as ApexRagClient,
        null,
        { enqueue } as unknown as JobQueue,
      );
      return { service, repository, rag, enqueue };
    }

    it('upload compartilhado não vai para a fila antes da aprovação', async () => {
      const enqueue = vi.fn();
      const service = new AgentDocumentService(
        {
          create: vi.fn(async (input) => ({
            ...input,
            reviewStatus: 'PENDING',
            indexStatus: 'PENDING',
            ownerUserId: account.id,
          })),
          findByContentHash: vi.fn().mockResolvedValue(null),
          find: vi.fn(async () => ({
            visibility: 'ORGANIZATION',
            reviewStatus: 'PENDING',
            indexStatus: 'PENDING',
            ownerUserId: account.id,
          })),
        } as unknown as AgentDocumentRepository,
        { put: vi.fn() } as unknown as ObjectStorage,
        {} as ApexRagClient,
        null,
        { enqueue } as unknown as JobQueue,
      );
      const result = await service.upload(
        account,
        org,
        sessionId,
        {
          originalname: 'a.md',
          mimetype: 'text/markdown',
          size: 1,
          buffer: Buffer.from('a'),
        },
        'ORGANIZATION',
      );
      expect(result.job).toBeNull();
      expect(enqueue).not.toHaveBeenCalled();
      await expect(
        service.index(account, org, sessionId, result.document.id),
      ).rejects.toThrow('awaiting review');
    });

    it('aprovação por ADMIN que não enviou enfileira a indexação', async () => {
      const t = setup();
      const result = await t.service.review(
        account,
        admin,
        sessionId,
        'x',
        'APPROVED',
        undefined,
      );
      expect(t.repository.review).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: account.id,
          decision: 'APPROVED',
          reason: null,
        }),
      );
      expect(t.enqueue).toHaveBeenCalledWith(
        'AGENT_DOCUMENT_INDEX',
        expect.anything(),
        expect.objectContaining({ organizationId: org.id }),
      );
      expect(result.job).not.toBeNull();
    });

    it('MEMBER e quem enviou não revisam; nada é gravado', async () => {
      const t = setup();
      await expect(
        t.service.review(account, org, sessionId, 'x', 'APPROVED', null),
      ).rejects.toThrow('OWNER or ADMIN');
      await expect(
        t.service.review(
          { ...account, id: uploader },
          admin,
          sessionId,
          'x',
          'APPROVED',
          null,
        ),
      ).rejects.toThrow('differ');
      expect(t.repository.review).not.toHaveBeenCalled();
    });

    it('rejeição tira do índice o que já tinha sido indexado antes da regra', async () => {
      const t = setup({ indexStatus: 'READY' });
      const result = await t.service.review(
        account,
        admin,
        sessionId,
        '00000000-0000-4000-8000-0000000000d1',
        'REJECTED',
        'fora do escopo',
      );
      expect(t.rag.remove).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: org.id }),
        '00000000-0000-4000-8000-0000000000d1',
      );
      expect(t.repository.setIndexStatus).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'PENDING' }),
      );
      expect(result.job).toBeNull();
      expect(t.enqueue).not.toHaveBeenCalled();
    });

    it('recuperação manda ao RAG só os documentos autorizados', async () => {
      const t = setup();
      const base = {
        indexStatus: 'READY',
        ownerUserId: uploader,
        ragPartIds: [] as string[],
      };
      t.repository.list.mockResolvedValue([
        {
          ...base,
          id: 'shared-ok',
          visibility: 'ORGANIZATION',
          reviewStatus: 'APPROVED',
        },
        {
          ...base,
          id: 'shared-pending',
          visibility: 'ORGANIZATION',
          reviewStatus: 'PENDING',
        },
        {
          ...base,
          id: 'other-private',
          visibility: 'PRIVATE',
          reviewStatus: 'NOT_REQUIRED',
        },
        {
          ...base,
          id: 'mine',
          ragPartIds: ['mine', 'mine-parte-2'],
          ownerUserId: account.id,
          visibility: 'PRIVATE',
          reviewStatus: 'NOT_REQUIRED',
        },
      ]);
      await t.service.retrieve(account, org, sessionId, 'q', 4);
      expect(t.rag.call).toHaveBeenCalledWith('/retrieve', expect.anything(), {
        namespace: 'estudos',
        question: 'q',
        top_k: 4,
        document_ids: ['shared-ok', 'mine', 'mine-parte-2'],
      });
    });
  });
});
