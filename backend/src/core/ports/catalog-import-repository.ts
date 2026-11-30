import type { AccountRole } from './auth-repository.js';
import type {
  CatalogImportProposal,
  CatalogImportStatus,
} from '../content/catalog-import.js';

export interface CatalogImportRepository {
  submit(input: {
    id: string;
    userId: string;
    role: AccountRole;
    proposal: CatalogImportProposal;
    storageKey: string;
    byteSize: number;
    checksum: string;
  }): Promise<{ id: string; status: 'REVIEW' }>;
  listForReview(input: {
    userId: string;
    role: AccountRole;
    status: CatalogImportStatus;
    /** Já dobrado por foldForSearch; null lista tudo. */
    search: string | null;
    limit: number;
    offset: number;
  }): Promise<{
    total: number;
    items: Array<{
      id: string;
      status: string;
      submittedBy: string;
      reviewedBy: string | null;
      createdAt: string;
      reviewedAt: string | null;
      reviewNotes: string | null;
      proposal: CatalogImportProposal;
    }>;
  }>;
  findForReview(input: {
    id: string;
    userId: string;
    role: AccountRole;
  }): Promise<{
    id: string;
    submittedBy: string;
    status: string;
    proposal: CatalogImportProposal;
  } | null>;
  review(input: {
    id: string;
    userId: string;
    role: AccountRole;
    decision: 'APPROVED' | 'REJECTED';
    notes: string;
  }): Promise<{ id: string; status: 'APPROVED' | 'REJECTED' }>;
}

export const CATALOG_IMPORT_REPOSITORY = Symbol('CATALOG_IMPORT_REPOSITORY');
