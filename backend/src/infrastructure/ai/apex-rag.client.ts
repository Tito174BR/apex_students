import type { OrganizationRole } from '../../core/organization/organization-policy.js';
import type { AgentConfig } from '../../platform/config/agent-config.js';
import { Logger } from '@nestjs/common';
import { AgentIdentityTokenService } from '../security/agent-identity-token.service.js';

export interface RagCallContext {
  userId: string;
  organizationId: string;
  role: OrganizationRole;
  sessionId: string;
}

/** The RAG service must verify both credentials and filter by signed org/doc ids. */
export class ApexRagClient {
  private readonly identities: AgentIdentityTokenService;
  private readonly logger = new Logger(ApexRagClient.name);
  constructor(private readonly config: AgentConfig) {
    this.identities = new AgentIdentityTokenService(config);
  }
  async call<T>(
    path: '/retrieve',
    context: RagCallContext,
    body: Record<string, unknown>,
  ): Promise<T> {
    const startedAt = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);
    try {
      let response: Response;
      try {
        response = await fetch(`${this.config.ragBaseUrl}${path}`, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.config.ragInternalToken}`,
            'X-Apex-Agent-Identity': this.identities.sign(context),
          },
          body: JSON.stringify(body),
        });
      } catch (error) {
        this.logger.error(
          `request ${path} failed after ${Date.now() - startedAt}ms: ${errorName(error)}`,
        );
        throw error;
      }
      if (!response.ok) {
        this.logger.error(
          `request ${path} returned ${response.status} after ${Date.now() - startedAt}ms`,
        );
        throw new RagRequestError(response.status);
      }
      return (await response.json()) as T;
    } finally {
      clearTimeout(timeout);
    }
  }

  async ingest<T>(
    context: RagCallContext,
    input: {
      documentId: string;
      namespace: string;
      visibility: string;
      filename: string;
      contentType: string;
      bytes: Uint8Array;
    },
    signal?: AbortSignal,
  ): Promise<T> {
    const form = new FormData();
    const bytes = new Uint8Array(input.bytes.byteLength);
    bytes.set(input.bytes);
    form.set('document_id', input.documentId);
    form.set('namespace', input.namespace);
    form.set('visibility', input.visibility);
    form.set(
      'file',
      new Blob([bytes.buffer], { type: input.contentType }),
      input.filename,
    );
    return this.request<T>(
      '/ingest',
      context,
      { method: 'POST', body: form },
      signal,
    );
  }

  /** Linhas do PDF ou DOCX com o nível de título quando o arquivo traz (BR-IMPORT-003). Sem estado. */
  async extractOutline(input: {
    filename: string;
    bytes: Uint8Array;
  }): Promise<{ text: string; level: number | null }[]> {
    const form = new FormData();
    const bytes = new Uint8Array(input.bytes.byteLength);
    bytes.set(input.bytes);
    // Nome neutro: o nome real do arquivo pode ter o nome do aluno e não precisa sair daqui.
    const extension = input.filename.slice(input.filename.lastIndexOf('.'));
    form.set('file', new Blob([bytes.buffer]), `arquivo${extension}`);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);
    try {
      const response = await fetch(`${this.config.ragBaseUrl}/extract`, {
        method: 'POST',
        body: form,
        signal: controller.signal,
        headers: { Authorization: `Bearer ${this.config.ragInternalToken}` },
      });
      if (response.status === 422 || response.status === 413) {
        const body = (await response.json().catch(() => ({}))) as {
          detail?: unknown;
        };
        throw new ExtractionRejected(
          typeof body.detail === 'string'
            ? body.detail
            : 'Não foi possível ler o arquivo.',
        );
      }
      if (!response.ok)
        throw new Error(`RAG request failed with status ${response.status}`);
      const body = (await response.json()) as {
        lines?: { text: string; level: number | null }[];
      };
      return Array.isArray(body.lines) ? body.lines : [];
    } finally {
      clearTimeout(timeout);
    }
  }

  remove<T>(context: RagCallContext, documentId: string): Promise<T> {
    return this.request<T>(
      `/documents/${encodeURIComponent(documentId)}`,
      context,
      { method: 'DELETE' },
    );
  }

  private async request<T>(
    path: string,
    context: RagCallContext,
    init: RequestInit,
    externalSignal?: AbortSignal,
  ): Promise<T> {
    const startedAt = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${this.config.ragInternalToken}`);
    headers.set('X-Apex-Agent-Identity', this.identities.sign(context));
    try {
      let response: Response;
      try {
        response = await fetch(`${this.config.ragBaseUrl}${path}`, {
          ...init,
          signal: externalSignal
            ? AbortSignal.any([controller.signal, externalSignal])
            : controller.signal,
          headers,
        });
      } catch (error) {
        this.logger.error(
          `request ${path} failed after ${Date.now() - startedAt}ms: ${errorName(error)}`,
        );
        throw error;
      }
      if (!response.ok) {
        this.logger.error(
          `request ${path} returned ${response.status} after ${Date.now() - startedAt}ms`,
        );
        throw new RagRequestError(response.status);
      }
      return (await response.json()) as T;
    } finally {
      clearTimeout(timeout);
    }
  }
}

/** O serviço leu o arquivo e recusou (PDF escaneado, DOCX inválido): a mensagem vai para o aluno. */
export class ExtractionRejected extends Error {}
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}

/** Resposta de erro do RAG; o status decide, por exemplo, se o documento vai em partes. */
export class RagRequestError extends Error {
  constructor(readonly status: number) {
    super(`RAG request failed with status ${status}`);
    this.name = 'RagRequestError';
  }
}
