import { createHash, randomUUID } from 'node:crypto';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { CatalogImportRepository } from '../../core/ports/catalog-import-repository.js';
import type { ObjectStorage } from '../../core/ports/object-storage.js';
import {
  CATALOG_REVIEW_PAGE_SIZE,
  canSubmitCatalogResearch,
  validateCatalogImport,
  validateCatalogReview,
  validateCatalogReviewQuery,
} from '../../core/content/catalog-import.js';

export class ContentImportError extends Error {
  constructor(
    public readonly code: 'FORBIDDEN' | 'UNAVAILABLE',
    message: string,
  ) {
    super(message);
  }
}

export class ContentImportService {
  constructor(
    private readonly repository: CatalogImportRepository | null,
    private readonly storage: ObjectStorage | null,
  ) {}

  async submit(account: AuthAccount, body: unknown) {
    if (!canSubmitCatalogResearch(account.role)) {
      throw new ContentImportError(
        'FORBIDDEN',
        'reviewer or admin role is required',
      );
    }
    if (!this.repository || !this.storage) {
      throw new ContentImportError(
        'UNAVAILABLE',
        'catalog import requires database and object storage',
      );
    }
    const proposal = validateCatalogImport(body);
    const id = randomUUID();
    const bytes = new TextEncoder().encode(JSON.stringify(proposal));
    const checksum = createHash('sha256').update(bytes).digest('hex');
    const storageKey = `catalog-imports/${id}.json`;
    await this.storage.put(storageKey, bytes, 'application/json');
    try {
      const result = await this.repository.submit({
        id,
        userId: account.id,
        role: account.role,
        proposal,
        storageKey,
        byteSize: bytes.byteLength,
        checksum,
      });
      // Reenvio de proposta já na fila: o arquivo novo ficaria órfão no storage.
      if (result.id !== id)
        await this.storage.remove(storageKey).catch(() => undefined);
      return result;
    } catch (error) {
      await this.storage.remove(storageKey).catch(() => undefined);
      throw error;
    }
  }

  async list(
    account: AuthAccount,
    filter: { status?: unknown; page?: unknown; search?: unknown },
  ) {
    if (!canSubmitCatalogResearch(account.role)) {
      throw new ContentImportError(
        'FORBIDDEN',
        'reviewer or admin role is required',
      );
    }
    if (!this.repository) {
      throw new ContentImportError(
        'UNAVAILABLE',
        'catalog review requires database',
      );
    }
    const query = validateCatalogReviewQuery(filter);
    const page = await this.repository.listForReview({
      userId: account.id,
      role: account.role,
      status: query.status,
      search: query.search,
      limit: CATALOG_REVIEW_PAGE_SIZE,
      offset: (query.page - 1) * CATALOG_REVIEW_PAGE_SIZE,
    });
    return { ...page, page: query.page, pageSize: CATALOG_REVIEW_PAGE_SIZE };
  }

  async review(account: AuthAccount, id: string, body: unknown) {
    if (!canSubmitCatalogResearch(account.role)) {
      throw new ContentImportError(
        'FORBIDDEN',
        'reviewer or admin role is required',
      );
    }
    if (!this.repository) {
      throw new ContentImportError(
        'UNAVAILABLE',
        'catalog review requires database',
      );
    }
    const current = await this.repository.findForReview({
      id,
      userId: account.id,
      role: account.role,
    });
    if (!current) throw new Error('catalog import not found');
    if (current.status !== 'REVIEW') {
      throw new Error('catalog import was already reviewed');
    }
    const value = isRecord(body) ? body : {};
    const review = validateCatalogReview({
      actorRole: account.role,
      actorId: account.id,
      submittedBy: current.submittedBy,
      decision: value.decision,
      notes: value.notes,
    });
    return this.repository.review({
      id,
      userId: account.id,
      role: account.role,
      ...review,
    });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
