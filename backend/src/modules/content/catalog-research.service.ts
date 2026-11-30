import { createHash, randomUUID } from 'node:crypto';
import { canSubmitCatalogResearch } from '../../core/content/catalog-import.js';
import {
  RESEARCH_MAX_PAGES,
  buildResearchProposal,
  hasSyllabus,
  mergeSubjects,
  parseResearchReply,
  pickResearchSource,
  researchDepth,
  researchMessages,
  researchProgramCode,
  researchSearchQueries,
  syllabusMessages,
  syllabusParts,
  validateCatalogResearchBatch,
  validateCatalogResearchRequest,
  type CatalogResearchRequest,
  type ResearchedSubject,
} from '../../core/content/catalog-research.js';
import type { WebResult } from '../../core/content/personal-topic.js';
import { importKindOf } from '../../core/content/content-import.js';
import type { AiProvider } from '../../core/ports/ai-provider.js';
import type {
  AccountRole,
  AuthAccount,
} from '../../core/ports/auth-repository.js';
import type {
  JobQueue,
  JobScope,
  PublicJob,
  QueuedJob,
} from '../../core/ports/job-queue.js';
import type { ObjectStorage } from '../../core/ports/object-storage.js';
import type { OrganizationRepository } from '../../core/ports/organization-repository.js';
import type {
  WebBrowser,
  WebResearcher,
} from '../../core/ports/web-researcher.js';
import { queueNameFrom } from '../../platform/config/worker-config.js';
import { ContentImportError } from './content-import.service.js';
import type { ContentImportService } from './content-import.service.js';

export const CATALOG_RESEARCH_JOB = 'CATALOG_RESEARCH';

export interface CatalogResearchJobPayload {
  request: CatalogResearchRequest;
  accountRole: AccountRole;
  fileKey: string | null;
  filename: string | null;
}

export interface ResearchUpload {
  originalname: string;
  size: number;
  buffer: Buffer;
}

interface Dependencies {
  jobs: JobQueue | null;
  organizations: OrganizationRepository | null;
  storage: ObjectStorage | null;
  /** Só no worker: */
  imports?: Pick<ContentImportService, 'submit'> | null;
  browser?: WebBrowser | null;
  /** Provedor `firecrawl`: busca e lê as páginas; a IA só extrai as matérias. */
  researcher?: WebResearcher | null;
  ai?: Pick<AiProvider, 'chat'> | null;
  extractor?: {
    extractOutline(input: {
      filename: string;
      bytes: Uint8Array;
    }): Promise<{ text: string }[]>;
  } | null;
}

/**
 * BR-CONTENT-013: o admin pede a pesquisa no painel, o worker acha e lê o edital, a IA lista
 * os nomes e o Core monta a proposta, que cai na Curadoria em REVIEW. Nada é publicado aqui.
 */
export class CatalogResearchService {
  constructor(private readonly deps: Dependencies) {}

  async start(account: AuthAccount, body: unknown, file?: ResearchUpload) {
    const scope = await this.scope(account);
    const value = isRecord(body) ? body : {};
    const request = validateCatalogResearchRequest(value);
    let fileKey: string | null = null;
    if (file) {
      // O PDF não diz de onde veio: o revisor precisa do link para conferir.
      if (!request.url)
        throw new Error('informe o link de onde veio o arquivo');
      const kind = importKindOf(file.originalname, file.size);
      if (!this.deps.storage)
        throw new ContentImportError(
          'UNAVAILABLE',
          'object storage unavailable',
        );
      fileKey = `catalog-research/${randomUUID()}.${kind}`;
      await this.deps.storage.put(
        fileKey,
        new Uint8Array(file.buffer),
        'application/octet-stream',
      );
    }
    return this.enqueue(account, scope, request, file, fileKey);
  }

  /** Várias provas, cursos ou matérias de uma vez: um job (e uma proposta) por item. */
  async startBatch(account: AuthAccount, body: unknown) {
    const scope = await this.scope(account);
    const requests = validateCatalogResearchBatch(isRecord(body) ? body : {});
    const jobs = [];
    // Cada item é idempotente: repetir o lote depois de uma falha não duplica nada.
    for (const request of requests)
      jobs.push(await this.enqueue(account, scope, request, undefined, null));
    return jobs;
  }

  private enqueue(
    account: AuthAccount,
    scope: JobScope,
    request: CatalogResearchRequest,
    file: ResearchUpload | undefined,
    fileKey: string | null,
  ) {
    const identity = createHash('sha256')
      .update(
        JSON.stringify([
          request,
          file ? createHash('sha256').update(file.buffer).digest('hex') : null,
        ]),
      )
      .digest('hex');
    return this.queue().enqueue<CatalogResearchJobPayload>(
      CATALOG_RESEARCH_JOB,
      {
        request,
        accountRole: account.role,
        fileKey,
        filename: file ? file.originalname : null,
      },
      {
        ...scope,
        queueName: queueNameFrom(),
        aggregateType: 'catalog-research',
        aggregateId: researchProgramCode(request.query),
        // Mesmo pedido já na fila devolve o job existente.
        idempotencyKey: identity,
        maxAttempts: 2,
        timeoutMs: 10 * 60_000,
      },
    );
  }

  async list(account: AuthAccount): Promise<PublicJob[]> {
    const scope = await this.scope(account);
    // shortcut: filtra as últimas 100 tarefas da conta; paginar se o admin passar disso.
    return (await this.queue().list(scope, 100)).filter(
      (job) => job.name === CATALOG_RESEARCH_JOB,
    );
  }

  async cancel(account: AuthAccount, id: string): Promise<PublicJob | null> {
    const scope = await this.scope(account);
    const job = await this.queue().get(scope, id);
    if (!job || job.name !== CATALOG_RESEARCH_JOB) return null;
    return this.queue().cancel(scope, id);
  }

  /** Worker: pesquisa, monta a proposta e envia para a Curadoria. */
  async process(
    job: QueuedJob,
    signal: AbortSignal,
    progress: (value: number, message: string) => Promise<void>,
  ): Promise<Record<string, unknown>> {
    if (!job.ownerUserId) throw new Error('tenant job scope is missing');
    const payload = job.payload as unknown as CatalogResearchJobPayload;
    const request = validateCatalogResearchRequest(payload.request);
    const imports = this.deps.imports;
    if (!imports) throw new Error('catalog import unavailable in worker');
    const found = payload.fileKey
      ? await this.readFile(request, payload, signal, progress)
      : await this.searchWeb(request, signal, progress);
    signal.throwIfAborted();
    await progress(90, 'Montando a proposta');
    const summary = await this.submit(job, payload, request, found);
    if (payload.fileKey)
      await this.deps.storage?.remove(payload.fileKey).catch(() => undefined);
    return summary;
  }

  /** Core monta a proposta e ela cai na Curadoria em REVIEW, em nome de quem pediu. */
  private async submit(
    job: QueuedJob,
    payload: CatalogResearchJobPayload,
    request: CatalogResearchRequest,
    found: {
      source: { url: string; title: string };
      subjects: ResearchedSubject[];
    },
  ): Promise<Record<string, unknown>> {
    const imports = this.deps.imports;
    if (!imports || !job.ownerUserId)
      throw new Error('catalog import unavailable');
    const proposal = buildResearchProposal({ request, ...found });
    const account = {
      id: job.ownerUserId,
      role: payload.accountRole,
    } as AuthAccount;
    const result = await imports.submit(account, proposal);
    return {
      importId: result.id,
      importStatus: result.status,
      program: proposal.program.name,
      source: proposal.source.url,
      subjects: proposal.subjects.length,
      topics: proposal.subjects.reduce((n, s) => n + s.topics.length, 0),
      subtopics: proposal.subjects.reduce(
        (n, s) =>
          n + s.topics.reduce((m, t) => m + (t.concepts?.length ?? 0), 0),
        0,
      ),
    };
  }

  private async searchWeb(
    request: CatalogResearchRequest,
    signal: AbortSignal,
    progress: (value: number, message: string) => Promise<void>,
  ) {
    const browser = this.deps.browser;
    if (!browser) {
      if (this.deps.researcher)
        return this.searchPages(request, signal, progress);
      throw new Error(
        'pesquisa na web desligada: configure GROQ_API_KEY ou FIRECRAWL_API_KEY',
      );
    }
    await progress(10, 'Procurando o edital na web');
    const reply = await browser.browse({
      messages: researchMessages(request),
      maxOutputTokens: 8_000,
      signal,
    });
    const parsed = parseResearchReply(reply.text);
    const source = pickResearchSource({
      claimed: parsed.source,
      requested: request.url,
      visited: reply.sources,
    });
    if (!source) throw new Error('a pesquisa não encontrou uma fonte https');
    return {
      source: { url: source.url, title: source.title || parsed.title || '' },
      subjects: parsed.subjects,
    };
  }

  private async readFile(
    request: CatalogResearchRequest,
    payload: CatalogResearchJobPayload,
    signal: AbortSignal,
    progress: (value: number, message: string) => Promise<void>,
  ) {
    const { storage, extractor, ai } = this.deps;
    if (!storage || !extractor || !ai)
      throw new Error('leitura de arquivo exige storage, apex-rag e IA');
    await progress(5, 'Lendo o arquivo');
    const bytes = await storage.get(payload.fileKey!);
    if (!bytes) throw new Error('arquivo da pesquisa não está no storage');
    const lines = await extractor.extractOutline({
      filename: payload.filename ?? 'edital.pdf',
      bytes,
    });
    const parts = syllabusParts(lines.map((line) => line.text));
    if (!parts.length) throw new Error('o arquivo não tem texto legível');
    return {
      source: { url: request.url!, title: '' },
      subjects: await this.extract(ai, request, parts, signal, (i, n) =>
        progress(
          10 + Math.round((i / n) * 75),
          `Lendo o conteúdo programático (${i + 1}/${n})`,
        ),
      ),
    };
  }

  /**
   * Firecrawl busca com várias consultas (termos do objetivo), junta as páginas sem repetir e
   * lê primeiro as que falam de conteúdo programático. Lê até RESEARCH_MAX_PAGES e fica com a
   * mais completa: a fonte é essa página, a proposta não mistura páginas diferentes.
   */
  private async searchPages(
    request: CatalogResearchRequest,
    signal: AbortSignal,
    progress: (value: number, message: string) => Promise<void>,
  ) {
    const { researcher, ai } = this.deps;
    if (!researcher || !ai)
      throw new Error('pesquisa pelo Firecrawl exige a IA configurada');
    const queries = researchSearchQueries(request);
    const seen = new Set<string>();
    const pages: WebResult[] = [];
    let searchError: unknown = null;
    for (const [index, query] of queries.entries()) {
      signal.throwIfAborted();
      await progress(
        5 + index * 5,
        `Procurando na web (${index + 1}/${queries.length})`,
      );
      // Uma consulta que falha não derruba as outras; sem nenhuma página, o erro sobe.
      const found = await researcher.search(query).catch((error: unknown) => {
        searchError = error;
        return [];
      });
      for (const page of found) {
        const key = page.url.trim().replace(/\/+$/, '').toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        if (
          pickResearchSource({
            claimed: null,
            requested: null,
            visited: [page],
          })
        )
          pages.push(page);
      }
    }
    if (!pages.length && searchError) throw searchError;
    const candidates = [
      ...pages.filter((page) => hasSyllabus(page.text)),
      ...pages.filter((page) => !hasSyllabus(page.text)),
    ].slice(0, RESEARCH_MAX_PAGES);
    let best: {
      source: { url: string; title: string };
      subjects: ResearchedSubject[];
    } | null = null;
    let bestDepth = 0;
    for (const [index, page] of candidates.entries()) {
      signal.throwIfAborted();
      const parts = syllabusParts(page.text.split('\n'));
      if (!parts.length) continue;
      const subjects = await this.extract(ai, request, parts, signal, (i, n) =>
        progress(
          20 + Math.round(((index + i / n) / candidates.length) * 65),
          `Lendo a página ${index + 1}/${candidates.length} (${i + 1}/${n})`,
        ),
      );
      const depth = researchDepth(subjects);
      if (depth > bestDepth) {
        best = { source: { url: page.url, title: page.title }, subjects };
        bestDepth = depth;
      }
    }
    if (!best)
      throw new Error('a pesquisa não encontrou conteúdo programático');
    return best;
  }

  private async extract(
    ai: Pick<AiProvider, 'chat'>,
    request: CatalogResearchRequest,
    parts: readonly string[],
    signal: AbortSignal,
    step: (index: number, total: number) => Promise<void>,
  ): Promise<ResearchedSubject[]> {
    const lists: ResearchedSubject[][] = [];
    for (const [index, part] of parts.entries()) {
      signal.throwIfAborted();
      await step(index, parts.length);
      const response = await ai.chat({
        messages: syllabusMessages(request, part),
        temperature: 0,
        maxOutputTokens: 4_000,
        reasoning: 'low',
      });
      lists.push(parseResearchReply(response.content).subjects);
    }
    return mergeSubjects(lists);
  }

  private scope(account: AuthAccount): Promise<JobScope> {
    return catalogJobScope(account, this.deps);
  }

  private queue(): JobQueue {
    if (!this.deps.jobs) throw new Error('job database unavailable');
    return this.deps.jobs;
  }
}

/** Escopo da fila para pedidos de catálogo feitos pelo painel (REVIEWER ou ADMIN). */
export async function catalogJobScope(
  account: AuthAccount,
  deps: Pick<Dependencies, 'jobs' | 'organizations'>,
): Promise<JobScope> {
  if (!canSubmitCatalogResearch(account.role)) {
    throw new ContentImportError(
      'FORBIDDEN',
      'reviewer or admin role is required',
    );
  }
  if (!deps.organizations || !deps.jobs) {
    throw new ContentImportError(
      'UNAVAILABLE',
      'catalog research requires database',
    );
  }
  // O painel não tem organização ativa; a fila exige uma (RLS). Usa a primeira da conta.
  const [organization] = await deps.organizations.list(
    account.id,
    account.role,
  );
  if (!organization) {
    throw new ContentImportError(
      'UNAVAILABLE',
      'account has no organization for background jobs',
    );
  }
  return {
    userId: account.id,
    accountRole: account.role,
    organizationId: organization.id,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
