import type { AccountRole } from './auth-repository.js';
import type { MemoryVisibility } from './agent-memory-repository.js';
import type {
  DocumentReviewDecision,
  DocumentReviewStatus,
} from '../content/agent-document-review.js';

export type DocumentIndexStatus =
  'PENDING' | 'INDEXING' | 'READY' | 'FAILED' | 'DELETED';
export interface AgentDocument {
  id: string;
  filename: string;
  contentType: string;
  visibility: MemoryVisibility;
  contentHash: string;
  storageKey: string;
  ragDocumentId: string | null;
  /** Ids das partes no RAG (BR-CONTENT-009); vazio = indexado só com o próprio id. */
  ragPartIds: string[];
  indexStatus: DocumentIndexStatus;
  indexError: string | null;
  ownerUserId: string;
  sourceUrl: string | null;
  extractionProvider: string | null;
  reviewStatus: DocumentReviewStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewReason: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface AgentDocumentRepository {
  list(input: Scope): Promise<AgentDocument[]>;
  find(input: Scope & { id: string }): Promise<AgentDocument | null>;
  findByContentHash(
    input: Scope & { contentHash: string },
  ): Promise<AgentDocument | null>;
  create(
    input: Scope & {
      id: string;
      filename: string;
      contentType: string;
      visibility: MemoryVisibility;
      contentHash: string;
      storageKey: string;
      sourceUrl?: string;
      extractionProvider?: string;
    },
  ): Promise<AgentDocument>;
  setIndexStatus(
    input: Scope & {
      id: string;
      status: DocumentIndexStatus;
      ragDocumentId?: string;
      ragPartIds?: string[];
      error?: string;
    },
  ): Promise<void>;
  /** Decisão de revisão pela conta do escopo; false se o documento não está mais pendente. */
  review(
    input: Scope & {
      id: string;
      decision: DocumentReviewDecision;
      reason: string | null;
    },
  ): Promise<boolean>;
  remove(input: Scope & { id: string }): Promise<boolean>;
  /** Todos os arquivos dos quais a conta é dona, em qualquer organização (exclusão de conta). */
  listOwnedFiles(userId: string): Promise<OwnedDocumentFile[]>;
}
export interface OwnedDocumentFile {
  id: string;
  organizationId: string;
  organizationRole: string;
  storageKey: string;
  ragPartIds: string[];
}
interface Scope {
  userId: string;
  accountRole: AccountRole;
  organizationId: string;
}
export const AGENT_DOCUMENT_REPOSITORY = Symbol('AGENT_DOCUMENT_REPOSITORY');
