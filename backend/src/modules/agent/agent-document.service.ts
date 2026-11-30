import {
  DOCUMENTS_UNAVAILABLE,
  DocumentFileMissingError,
  DuplicateDocumentError,
  isDuplicateDocument,
  isSystemError,
} from './system-error.js';
import { createHash, randomUUID } from 'node:crypto';
import type { AgentDocumentRepository } from '../../core/ports/agent-document-repository.js';
import type {
  AccountRole,
  AuthAccount,
} from '../../core/ports/auth-repository.js';
import type { JobQueue, PublicJob } from '../../core/ports/job-queue.js';
import type { OrganizationMembership } from '../../core/ports/organization-repository.js';
import type { ObjectStorage } from '../../core/ports/object-storage.js';
import type { WebContentExtractor } from '../../core/ports/web-content-extractor.js';
import { queueNameFrom } from '../../platform/config/worker-config.js';
import type { DocumentSplitter } from '../../core/ports/document-splitter.js';
import {
  MAX_RAG_PARTS,
  ragDocumentIds,
  ragPartId,
} from '../../core/content/agent-document-parts.js';
import { validateDiscoveryUrl } from '../../core/content/discovery-source.js';
import {
  buildPreview,
  canPreviewDocument,
  previewSourceOf,
  textOutline,
} from '../../core/content/agent-document-preview.js';
import {
  canIndexDocument,
  isRetrievableBy,
  validateDocumentReview,
} from '../../core/content/agent-document-review.js';
import { canWrite } from '../../core/organization/organization-policy.js';
import type { OrganizationRole } from '../../core/organization/organization-policy.js';
import {
  RagRequestError,
  type ApexRagClient,
  type RagCallContext,
} from '../../infrastructure/ai/apex-rag.client.js';

const MAX_BYTES = 5 * 1024 * 1024;
const EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.pdf',
  '.docx',
  '.py',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.json',
  '.yml',
  '.yaml',
  '.sql',
  '.html',
  '.css',
  '.go',
  '.java',
  '.sh',
]);
export interface AgentUpload {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface DocumentIndexJobPayload {
  documentId: string;
  sessionId: string;
  accountRole: AccountRole;
  organizationRole: OrganizationRole;
}

export interface DocumentDiscoveryJobPayload {
  url: string;
  visibility: 'PRIVATE' | 'ORGANIZATION';
  sessionId: string;
  accountRole: AccountRole;
  organizationRole: OrganizationRole;
}

export interface DocumentOperation {
  document: Awaited<ReturnType<AgentDocumentRepository['find']>>;
  /** null quando o documento compartilhado aguarda revisão e não vai para o índice ainda. */
  job: PublicJob | null;
}

/** O backend só manda ao RAG os ids que o usuário pode recuperar; o RAG aceita até 200. */
const RETRIEVE_DOCUMENT_LIMIT = 200;

export type RemovalHook = (
  account: AuthAccount,
  documentId: string,
) => Promise<void>;

/** Espera antes de reler um arquivo que o armazenamento ainda não devolveu. */
const OBJECT_RETRY_MS = 750;

export class AgentDocumentService {
  constructor(
    private readonly repository: AgentDocumentRepository | null,
    private readonly storage: ObjectStorage | null,
    private readonly rag: ApexRagClient | null,
    private readonly webExtractor: WebContentExtractor | null = null,
    private readonly jobs: JobQueue | null = null,
    private readonly splitter: DocumentSplitter | null = null,
  ) {}
  assertWorkerReady(): void {
    this.repo();
    this.store();
    this.client();
    this.queue();
  }
  list(account: AuthAccount, org: OrganizationMembership) {
    return this.repo().list(this.scope(account, org));
  }
  private readonly removalHooks: RemovalHook[] = [];
  /** Quem guarda algo derivado do documento (ex.: importação para a trilha) apaga junto. */
  onRemove(hook: RemovalHook): void {
    this.removalHooks.push(hook);
  }
  /** Arquivo original, só para o dono: a importação para a trilha é pessoal (BR-IMPORT-008). */
  async readOwnFile(
    account: AuthAccount,
    org: OrganizationMembership,
    id: string,
  ): Promise<{ filename: string; bytes: Uint8Array }> {
    const document = await this.repo().find({
      ...this.scope(account, org),
      id,
    });
    if (!document || document.ownerUserId !== account.id)
      throw new Error('document not found');
    const bytes = await this.store().get(document.storageKey);
    if (!bytes) throw new DocumentFileMissingError();
    return { filename: document.filename, bytes };
  }
  /** Assuntos e começo do texto, lidos na hora do arquivo; nada é gravado (BR-CONTENT-010). */
  async preview(account: AuthAccount, org: OrganizationMembership, id: string) {
    const document = await this.repo().find({
      ...this.scope(account, org),
      id,
    });
    if (!document || !canPreviewDocument(document, account.id, org.role))
      throw new Error('document not found');
    const source = previewSourceOf(document.filename);
    if (source === 'UNSUPPORTED') return { supported: false, sections: [] };
    const bytes = await this.store().get(document.storageKey);
    if (!bytes) throw new DocumentFileMissingError();
    const lines =
      source === 'TEXT'
        ? textOutline(new TextDecoder().decode(bytes))
        : await this.client().extractOutline({
            filename: document.filename,
            bytes,
          });
    return { supported: true, ...buildPreview(lines) };
  }
  async upload(
    account: AuthAccount,
    org: OrganizationMembership,
    sessionId: string,
    file: AgentUpload | undefined,
    visibility: unknown,
  ) {
    if (!canWrite(org.role)) throw new Error('VIEWER cannot upload documents');
    if (!file?.buffer.length) throw new Error('document file is required');
    if (file.size > MAX_BYTES) throw new Error('document exceeds 5 MB');
    const filename = safeFilename(file.originalname);
    assertExtension(filename);
    const selected = visibility ?? 'PRIVATE';
    if (selected !== 'PRIVATE' && selected !== 'ORGANIZATION')
      throw new Error('invalid visibility');
    const document = await this.persist(account, org, {
      filename,
      contentType: file.mimetype || 'application/octet-stream',
      bytes: file.buffer,
      visibility: selected,
    });
    if (!canIndexDocument(document)) return { document, job: null };
    return this.enqueueIndex(
      account,
      org,
      sessionId,
      document.id,
      `upload:${document.contentHash}`,
    );
  }
  async discover(
    account: AuthAccount,
    org: OrganizationMembership,
    sessionId: string,
    source: unknown,
    visibility: unknown,
  ) {
    if (!canWrite(org.role))
      throw new Error('VIEWER cannot discover documents');
    const selected = visibility ?? 'PRIVATE';
    if (selected !== 'PRIVATE' && selected !== 'ORGANIZATION')
      throw new Error('invalid visibility');
    const { url } = validateDiscoveryUrl(source);
    if (!this.webExtractor) throw new Error('Content Discovery unavailable');
    const job = await this.queue().enqueue<DocumentDiscoveryJobPayload>(
      'AGENT_DOCUMENT_DISCOVERY',
      {
        url,
        visibility: selected,
        sessionId,
        accountRole: account.role,
        organizationRole: org.role,
      },
      {
        ...this.scope(account, org),
        queueName: queueNameFrom(),
        aggregateType: 'discovery-url',
        aggregateId: createHash('sha256').update(url).digest('hex'),
        idempotencyKey: createHash('sha256')
          .update(`${org.id}:${account.id}:${url}:${selected}`)
          .digest('hex'),
        maxAttempts: 4,
        timeoutMs: 390_000,
      },
    );
    return { document: null, job } satisfies DocumentOperation;
  }
  private async persist(
    account: AuthAccount,
    org: OrganizationMembership,
    input: {
      filename: string;
      contentType: string;
      bytes: Buffer;
      visibility: 'PRIVATE' | 'ORGANIZATION';
      sourceUrl?: string;
      extractionProvider?: string;
    },
  ) {
    if (input.bytes.length > MAX_BYTES)
      throw new Error('document exceeds 5 MB');
    const id = randomUUID();
    const storageKey = `agent-documents/${org.id}/${id}/${input.filename}`;
    const contentHash = createHash('sha256').update(input.bytes).digest('hex');
    const scope = this.scope(account, org);
    const existing = await this.repo().findByContentHash({
      ...scope,
      contentHash,
    });
    if (existing) return existing;
    await this.store().put(storageKey, input.bytes, input.contentType);
    let document;
    try {
      document = await this.repo().create({
        ...scope,
        id,
        filename: input.filename,
        contentType: input.contentType,
        visibility: input.visibility,
        contentHash,
        storageKey,
        sourceUrl: input.sourceUrl,
        extractionProvider: input.extractionProvider,
      });
    } catch (error) {
      await this.store()
        .remove(storageKey)
        .catch(() => undefined);
      throw isDuplicateDocument(error) ? new DuplicateDocumentError() : error;
    }
    return document;
  }
  async index(
    account: AuthAccount,
    org: OrganizationMembership,
    sessionId: string,
    id: string,
  ) {
    if (!canWrite(org.role)) throw new Error('VIEWER cannot index documents');
    const scope = this.scope(account, org);
    const document = await this.repo().find({ ...scope, id });
    if (!document) throw new Error('document not found');
    if (
      document.ownerUserId !== account.id &&
      !['OWNER', 'ADMIN'].includes(org.role)
    )
      throw new Error('document not found');
    if (!canIndexDocument(document))
      throw new Error('document awaiting review');
    return this.enqueueIndex(
      account,
      org,
      sessionId,
      document.id,
      `reindex:${document.id}:${document.updatedAt}`,
    );
  }

  /**
   * Decisão humana sobre um documento compartilhado (BR-CONTENT-008). Aprovado vai
   * para a fila de indexação; rejeitado sai do índice, caso tenha entrado antes da regra.
   */
  async review(
    account: AuthAccount,
    org: OrganizationMembership,
    sessionId: string,
    id: string,
    decision: unknown,
    reason: unknown,
  ): Promise<DocumentOperation> {
    const scope = this.scope(account, org);
    const document = await this.repo().find({ ...scope, id });
    if (!document) throw new Error('document not found');
    const review = validateDocumentReview({
      document,
      reviewerId: account.id,
      reviewerRole: org.role,
      decision,
      reason,
    });
    if (!(await this.repo().review({ ...scope, id, ...review })))
      throw new Error('document is not awaiting review');
    if (review.decision === 'APPROVED')
      return this.enqueueIndex(account, org, sessionId, id, `approved:${id}`);
    if (document.indexStatus !== 'PENDING') {
      for (const ragId of ragDocumentIds(document))
        await this.client().remove(
          this.context(account, org, sessionId),
          ragId,
        );
      await this.repo().setIndexStatus({ ...scope, id, status: 'PENDING' });
    }
    return { document: await this.repo().find({ ...scope, id }), job: null };
  }

  async processIndexJob(
    organizationId: string,
    ownerUserId: string,
    payload: DocumentIndexJobPayload,
    signal: AbortSignal,
    progress: (value: number, message: string) => Promise<void>,
  ): Promise<Record<string, unknown>> {
    validateIndexPayload(payload);
    const scope = {
      userId: ownerUserId,
      accountRole: payload.accountRole,
      organizationId,
    };
    const document = await this.repo().find({
      ...scope,
      id: payload.documentId,
    });
    if (!document) throw new Error('document not found');
    // Revalida na execução: o job pode ter sido enfileirado antes de uma rejeição.
    if (!canIndexDocument(document))
      throw new Error('document awaiting review');
    const context: RagCallContext = {
      userId: ownerUserId,
      organizationId,
      role: payload.organizationRole,
      sessionId: payload.sessionId,
    };
    const partIds: string[] = [];
    // Leitura do storage dentro do try: falha aqui também precisa virar FAILED,
    // senão o documento fica PENDING sem opção de reindexar.
    try {
      await progress(10, 'Lendo artefato no RustFS');
      // Duas leituras curtas: o RustFS pode demorar a servir um arquivo recém-enviado.
      let bytes = await this.store().get(document.storageKey);
      if (!bytes) {
        await new Promise((resolve) => setTimeout(resolve, OBJECT_RETRY_MS));
        bytes = await this.store().get(document.storageKey);
      }
      if (!bytes)
        throw new Error(
          'O arquivo não está no armazenamento. Envie o documento de novo.',
        );
      await this.repo().setIndexStatus({
        ...scope,
        id: document.id,
        status: 'INDEXING',
      });
      await progress(25, 'Extraindo conteúdo e gerando embeddings');
      await this.ingestParts(
        context,
        document,
        bytes,
        partIds,
        signal,
        progress,
      );
      if (!partIds.length) throw new Error('Arquivo sem texto indexável');
      await progress(90, 'Finalizando catálogo do documento');
      await this.repo().setIndexStatus({
        ...scope,
        id: document.id,
        status: 'READY',
        ragDocumentId: document.id,
        ragPartIds: partIds,
      });
      // Partes de uma indexação anterior maior: saem do RAG (já não são recuperadas).
      await this.removeRagIds(
        context,
        ragDocumentIds(document).filter((id) => !partIds.includes(id)),
      );
      return {
        documentId: document.id,
        indexStatus: 'READY',
        parts: partIds.length,
      };
    } catch (error) {
      // Partes novas desta tentativa não ficam órfãs no RAG.
      await this.removeRagIds(
        context,
        partIds.filter((id) => !ragDocumentIds(document).includes(id)),
      );
      await this.repo().setIndexStatus({
        ...scope,
        id: document.id,
        status: signal.aborted ? 'PENDING' : 'FAILED',
        error: signal.aborted ? 'indexing cancelled' : safeError(error),
      });
      throw error;
    }
  }

  /**
   * Envia o arquivo ao RAG; se ele recusar por tamanho (413), divide em metades e
   * envia cada uma, recursivamente (BR-CONTENT-009). Cada parte aceita recebe o
   * próximo id determinístico, então reindexar regrava as mesmas partes.
   */
  private async ingestParts(
    context: RagCallContext,
    document: {
      id: string;
      visibility: string;
      filename: string;
      contentType: string;
    },
    bytes: Uint8Array,
    partIds: string[],
    signal: AbortSignal,
    progress: (value: number, message: string) => Promise<void>,
    split = false,
  ): Promise<void> {
    if (partIds.length >= MAX_RAG_PARTS)
      throw new Error(`documento excede ${MAX_RAG_PARTS} partes`);
    const id = ragPartId(document.id, partIds.length);
    try {
      await this.client().ingest(
        context,
        {
          documentId: id,
          namespace: 'estudos',
          visibility: document.visibility,
          filename: document.filename,
          contentType: document.contentType,
          bytes,
        },
        signal,
      );
      partIds.push(id);
      if (split)
        await progress(
          Math.min(85, 25 + partIds.length * 5),
          `Parte ${partIds.length} indexada`,
        );
      return;
    } catch (error) {
      // Parte só com imagem (sem texto) não derruba o documento inteiro.
      if (split && error instanceof RagRequestError && error.status === 422)
        return;
      if (!(error instanceof RagRequestError) || error.status !== 413)
        throw error;
    }
    const halves = await this.splitter?.split(bytes, document.filename);
    if (!halves)
      throw new Error(
        'Arquivo extenso demais para indexar: não foi possível dividi-lo em partes menores',
      );
    for (const half of halves)
      await this.ingestParts(
        context,
        document,
        half,
        partIds,
        signal,
        progress,
        true,
      );
  }

  private async removeRagIds(context: RagCallContext, ids: string[]) {
    // Melhor esforço: parte que não está na lista do documento nunca é recuperada.
    for (const id of ids)
      await this.client()
        .remove(context, id)
        .catch(() => undefined);
  }

  async processDiscoveryJob(
    organizationId: string,
    ownerUserId: string,
    payload: DocumentDiscoveryJobPayload,
    signal: AbortSignal,
    progress: (value: number, message: string) => Promise<void>,
  ): Promise<Record<string, unknown>> {
    validateDiscoveryPayload(payload);
    if (signal.aborted) throw signal.reason;
    await progress(5, 'Lendo conteúdo público');
    const extracted = await this.extractor().extract(payload.url);
    if (signal.aborted) throw signal.reason;
    const hostname = new URL(payload.url).hostname.replace(/^www\./, '');
    const bytes = Buffer.from(extracted.markdown, 'utf8');
    const account = workerAccount(ownerUserId, payload.accountRole);
    const organization = workerOrganization(
      organizationId,
      payload.organizationRole,
    );
    await progress(15, 'Salvando artefato no RustFS');
    const document = await this.persist(account, organization, {
      filename: safeFilename(`${extracted.title || hostname}.md`),
      contentType: 'text/markdown',
      bytes,
      visibility: payload.visibility,
      sourceUrl: extracted.url,
      extractionProvider: 'FIRECRAWL',
    });
    if (!canIndexDocument(document))
      return { documentId: document.id, reviewStatus: document.reviewStatus };
    return this.processIndexJob(
      organizationId,
      ownerUserId,
      { ...payload, documentId: document.id },
      signal,
      progress,
    );
  }

  private async enqueueIndex(
    account: AuthAccount,
    org: OrganizationMembership,
    sessionId: string,
    documentId: string,
    idempotencyKey: string,
  ): Promise<DocumentOperation> {
    const scope = this.scope(account, org);
    await this.repo().setIndexStatus({
      ...scope,
      id: documentId,
      status: 'PENDING',
    });
    const document = await this.repo().find({ ...scope, id: documentId });
    if (!document) throw new Error('document not found');
    const job = await this.queue().enqueue<DocumentIndexJobPayload>(
      'AGENT_DOCUMENT_INDEX',
      {
        documentId,
        sessionId,
        accountRole: account.role,
        organizationRole: org.role,
      },
      {
        ...scope,
        queueName: queueNameFrom(),
        aggregateType: 'agent-document',
        aggregateId: documentId,
        idempotencyKey,
        maxAttempts: 4,
        // Documento em partes faz várias chamadas ao RAG; 900 s é o teto da fila.
        timeoutMs: 900_000,
      },
    );
    return { document, job };
  }
  async retrieve(
    account: AuthAccount,
    org: OrganizationMembership,
    sessionId: string,
    question: string,
    topK: number,
  ) {
    // Lista vazia ainda recupera os lotes do LAB importados por OWNER/ADMIN (ADR 010/011).
    const documents = (await this.repo().list(this.scope(account, org)))
      .filter((item) => isRetrievableBy(item, account.id))
      .flatMap(ragDocumentIds)
      .slice(0, RETRIEVE_DOCUMENT_LIMIT);
    return this.client().call<{ sources: RetrievedSource[] }>(
      '/retrieve',
      this.context(account, org, sessionId),
      { namespace: 'estudos', question, top_k: topK, document_ids: documents },
    );
  }
  /**
   * Trechos de um documento só (BR-PERSONAL-007), para estudar o assunto que veio dele.
   * Documento que a pessoa não pode recuperar dá lista vazia, sem chamar o RAG: lista vazia
   * no /retrieve traria os lotes do LAB da organização.
   */
  async retrieveFromDocument(
    account: AuthAccount,
    org: OrganizationMembership,
    sessionId: string,
    documentId: string,
    question: string,
    topK: number,
  ): Promise<RetrievedSource[]> {
    const document = await this.repo().find({
      ...this.scope(account, org),
      id: documentId,
    });
    if (!document || !isRetrievableBy(document, account.id)) return [];
    const { sources } = await this.client().call<{
      sources: RetrievedSource[];
    }>('/retrieve', this.context(account, org, sessionId), {
      namespace: 'estudos',
      question,
      top_k: topK,
      document_ids: ragDocumentIds(document),
    });
    return sources ?? [];
  }
  async remove(
    account: AuthAccount,
    org: OrganizationMembership,
    sessionId: string,
    id: string,
  ) {
    const scope = this.scope(account, org);
    const document = await this.repo().find({ ...scope, id });
    if (!document) throw new Error('document not found');
    if (
      document.ownerUserId !== account.id &&
      !(
        document.visibility === 'ORGANIZATION' &&
        ['OWNER', 'ADMIN'].includes(org.role)
      )
    )
      throw new Error('document not found');
    // Antes de apagar: se um gancho falhar, o documento fica e a exclusão pode ser repetida.
    for (const hook of this.removalHooks) await hook(account, document.id);
    for (const ragId of ragDocumentIds(document))
      await this.client().remove(this.context(account, org, sessionId), ragId);
    await this.store().remove(document.storageKey);
    return this.repo().remove({ ...scope, id });
  }
  private scope(account: AuthAccount, org: OrganizationMembership) {
    return {
      userId: account.id,
      accountRole: account.role,
      organizationId: org.id,
    };
  }
  private context(
    account: AuthAccount,
    org: OrganizationMembership,
    sessionId: string,
  ): RagCallContext {
    return {
      userId: account.id,
      organizationId: org.id,
      role: org.role,
      sessionId,
    };
  }
  private repo() {
    if (!this.repository) throw new Error('document database unavailable');
    return this.repository;
  }
  private store() {
    if (!this.storage) throw new Error('object storage unavailable');
    return this.storage;
  }
  private client() {
    if (!this.rag)
      throw new Error(
        'RAG indisponível: o serviço de leitura de documentos não está configurado.',
      );
    return this.rag;
  }
  private queue() {
    if (!this.jobs) throw new Error('job database unavailable');
    return this.jobs;
  }
  private extractor() {
    if (!this.webExtractor) throw new Error('Content Discovery unavailable');
    return this.webExtractor;
  }
}
export interface RetrievedSource {
  page?: number | null;
  text?: unknown;
}

function safeFilename(value: string) {
  return (
    value
      .normalize('NFKD')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 180) || 'document.txt'
  );
}
function assertExtension(value: string) {
  const dot = value.lastIndexOf('.');
  if (dot < 0 || !EXTENSIONS.has(value.slice(dot).toLowerCase()))
    throw new Error('unsupported document type');
}
function safeError(error: unknown) {
  // Vai para o banco e aparece na tela: sem endereço interno.
  if (isSystemError(error)) return DOCUMENTS_UNAVAILABLE;
  return error instanceof Error
    ? error.message.slice(0, 500)
    : 'indexing failed';
}

const ACCOUNT_ROLES = new Set<AccountRole>([
  'STUDENT',
  'EDUCATOR',
  'REVIEWER',
  'ADMIN',
  'SERVICE',
]);
const ORGANIZATION_ROLES = new Set<OrganizationRole>([
  'OWNER',
  'ADMIN',
  'MEMBER',
  'VIEWER',
]);

function validateIndexPayload(
  payload: DocumentIndexJobPayload,
): asserts payload is DocumentIndexJobPayload {
  if (
    typeof payload.documentId !== 'string' ||
    typeof payload.sessionId !== 'string' ||
    !ACCOUNT_ROLES.has(payload.accountRole) ||
    !ORGANIZATION_ROLES.has(payload.organizationRole)
  )
    throw new Error('invalid document index job payload');
}

function validateDiscoveryPayload(
  payload: DocumentDiscoveryJobPayload,
): asserts payload is DocumentDiscoveryJobPayload {
  validateDiscoveryUrl(payload.url);
  if (
    (payload.visibility !== 'PRIVATE' &&
      payload.visibility !== 'ORGANIZATION') ||
    typeof payload.sessionId !== 'string' ||
    !ACCOUNT_ROLES.has(payload.accountRole) ||
    !ORGANIZATION_ROLES.has(payload.organizationRole)
  )
    throw new Error('invalid document discovery job payload');
}

function workerAccount(id: string, role: AccountRole): AuthAccount {
  return { id, role } as AuthAccount;
}

function workerOrganization(
  id: string,
  role: OrganizationRole,
): OrganizationMembership {
  return { id, role } as OrganizationMembership;
}
