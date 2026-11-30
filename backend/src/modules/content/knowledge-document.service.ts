import { createHash, randomUUID } from 'node:crypto';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { KnowledgeRepository } from '../../core/ports/knowledge-repository.js';
import type { ObjectStorage } from '../../core/ports/object-storage.js';
import { validateCatalogReview } from '../../core/content/catalog-import.js';
import {
  assertKnowledgeContentType,
  canManageKnowledge,
  chunkKnowledgeText,
  decodeKnowledgeText,
  validateKnowledgeDocumentMetadata,
} from '../../core/content/knowledge-document.js';
import { ContentImportError } from './content-import.service.js';

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const MAX_CHUNKS = 2_000;

export interface UploadedKnowledgeDocument {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export class KnowledgeDocumentService {
  constructor(
    private readonly repository: KnowledgeRepository | null,
    private readonly storage: ObjectStorage | null,
  ) {}

  async submit(
    account: AuthAccount,
    file: UploadedKnowledgeDocument | undefined,
    body: unknown,
  ) {
    this.assertManager(account);
    const repository = this.requiredRepository();
    if (!this.storage) {
      throw new ContentImportError(
        'UNAVAILABLE',
        'knowledge import requires object storage',
      );
    }
    if (!file?.buffer?.byteLength) throw new Error('document file is required');
    if (file.size > MAX_DOCUMENT_BYTES)
      throw new Error('document is too large');
    const contentType = file.mimetype.split(';', 1)[0]?.trim().toLowerCase();
    if (!contentType) throw new Error('document content type is required');
    assertKnowledgeContentType(contentType);
    const metadata = validateKnowledgeDocumentMetadata(body);
    const extractedText = decodeKnowledgeText(file.buffer);
    const chunks = chunkKnowledgeText(extractedText);
    if (!chunks.length || chunks.length > MAX_CHUNKS) {
      throw new Error('document produced an invalid number of chunks');
    }
    const id = randomUUID();
    const checksum = createHash('sha256').update(file.buffer).digest('hex');
    const storageKey = `knowledge-imports/${id}/${safeFilename(file.originalname)}`;
    await this.storage.put(storageKey, file.buffer, contentType);
    try {
      return await repository.submit({
        id,
        userId: account.id,
        role: account.role,
        metadata,
        storageKey,
        contentType,
        byteSize: file.size,
        checksum,
        extractedText,
        chunks,
      });
    } catch (error) {
      await this.storage.remove(storageKey).catch(() => undefined);
      throw error;
    }
  }

  list(account: AuthAccount, status: unknown) {
    this.assertManager(account);
    const normalized =
      status === undefined || status === '' ? 'REVIEW' : status;
    if (
      typeof normalized !== 'string' ||
      !['REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED'].includes(normalized)
    ) {
      throw new Error('invalid knowledge import status');
    }
    return this.requiredRepository().listForReview({
      userId: account.id,
      role: account.role,
      status: normalized as 'REVIEW' | 'APPROVED' | 'REJECTED' | 'ARCHIVED',
    });
  }

  async review(account: AuthAccount, id: string, body: unknown) {
    this.assertManager(account);
    const repository = this.requiredRepository();
    const current = await repository.findForReview({
      id,
      userId: account.id,
      role: account.role,
    });
    if (!current) throw new Error('knowledge document not found');
    if (current.status !== 'REVIEW') {
      throw new Error('knowledge document was already reviewed');
    }
    const value = isRecord(body) ? body : {};
    const review = validateCatalogReview({
      actorRole: account.role,
      actorId: account.id,
      submittedBy: current.submittedBy,
      decision: value.decision,
      notes: value.notes,
    });
    return repository.review({
      id,
      userId: account.id,
      role: account.role,
      ...review,
    });
  }

  private assertManager(account: AuthAccount): void {
    if (!canManageKnowledge(account.role)) {
      throw new ContentImportError(
        'FORBIDDEN',
        'reviewer or admin role is required',
      );
    }
  }

  private requiredRepository(): KnowledgeRepository {
    if (!this.repository) {
      throw new ContentImportError(
        'UNAVAILABLE',
        'knowledge import requires database',
      );
    }
    return this.repository;
  }
}

function safeFilename(value: string): string {
  const name = value
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180);
  return name || 'document.txt';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
