import type { AccountRole } from './auth-repository.js';
import type { KnowledgeDocumentMetadata } from '../content/knowledge-document.js';

export interface KnowledgeExcerpt {
  chunkId: string;
  title: string;
  sourceUrl: string;
  body: string;
}

export interface KnowledgeRepository {
  submit(input: {
    id: string;
    userId: string;
    role: AccountRole;
    metadata: KnowledgeDocumentMetadata;
    storageKey: string;
    contentType: string;
    byteSize: number;
    checksum: string;
    extractedText: string;
    chunks: readonly string[];
  }): Promise<{ id: string; status: 'REVIEW' }>;
  listForReview(input: {
    userId: string;
    role: AccountRole;
    status: 'REVIEW' | 'APPROVED' | 'REJECTED' | 'ARCHIVED';
  }): Promise<
    Array<{
      id: string;
      title: string;
      status: string;
      submittedBy: string;
      reviewedBy: string | null;
      createdAt: string;
      reviewedAt: string | null;
      reviewNotes: string | null;
    }>
  >;
  findForReview(input: {
    id: string;
    userId: string;
    role: AccountRole;
  }): Promise<{ id: string; submittedBy: string; status: string } | null>;
  review(input: {
    id: string;
    userId: string;
    role: AccountRole;
    decision: 'APPROVED' | 'REJECTED';
    notes: string;
  }): Promise<{ id: string; status: 'APPROVED' | 'REJECTED' }>;
  searchApproved(query: string, limit: number): Promise<KnowledgeExcerpt[]>;
}

export const KNOWLEDGE_REPOSITORY = Symbol('KNOWLEDGE_REPOSITORY');
