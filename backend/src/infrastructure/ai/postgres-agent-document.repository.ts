import type {
  AgentDocument,
  AgentDocumentRepository,
} from '../../core/ports/agent-document-repository.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import type { RawSqlClient } from '../../platform/database/rls-database-context.js';
import type { AccountRole } from '../../core/ports/auth-repository.js';

// Mesmo predicado da política documents_read: o RLS libera ADMIN da plataforma
// (is_privileged), e documento PRIVATE continua só do dono (REG-AGENT-004).
const READABLE = "(visibility = 'ORGANIZATION' OR owner_user_id = $2)";
const COLUMNS =
  'id,filename,content_type,visibility,content_hash,storage_key,rag_document_id,rag_part_ids,index_status,index_error,owner_user_id,source_url,extraction_provider,created_at,updated_at,review_status,reviewed_by,reviewed_at,review_reason';

interface Row {
  id: string;
  filename: string;
  content_type: string;
  visibility: AgentDocument['visibility'];
  content_hash: string;
  storage_key: string;
  rag_document_id: string | null;
  rag_part_ids: string[];
  index_status: AgentDocument['indexStatus'];
  index_error: string | null;
  owner_user_id: string;
  source_url: string | null;
  extraction_provider: string | null;
  review_status: AgentDocument['reviewStatus'];
  reviewed_by: string | null;
  reviewed_at: Date | string | null;
  review_reason: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}
export class PostgresAgentDocumentRepository implements AgentDocumentRepository {
  constructor(private readonly database: RlsDatabaseContext) {}
  listOwnedFiles(userId: string) {
    return this.database.runAsService(async (client) =>
      (
        await client.query<{
          id: string;
          organization_id: string;
          role: string | null;
          storage_key: string;
          rag_part_ids: string[];
        }>(
          `SELECT d.id, d.organization_id, d.storage_key, d.rag_part_ids, m.role::text AS role
             FROM agent.documents d
             LEFT JOIN identity.organization_members m
               ON m.organization_id = d.organization_id AND m.user_id = d.owner_user_id
            WHERE d.owner_user_id = $1`,
          [userId],
        )
      ).rows.map((row) => ({
        id: row.id,
        organizationId: row.organization_id,
        organizationRole: row.role ?? 'MEMBER',
        storageKey: row.storage_key,
        ragPartIds: row.rag_part_ids,
      })),
    );
  }
  list(input: Parameters<AgentDocumentRepository['list']>[0]) {
    return this.scope(input, async (client) =>
      (
        await client.query<Row>(
          `SELECT ${COLUMNS} FROM agent.documents WHERE organization_id=$1 AND ${READABLE} AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 200`,
          [input.organizationId, input.userId],
        )
      ).rows.map(map),
    );
  }
  find(input: Parameters<AgentDocumentRepository['find']>[0]) {
    return this.scope(input, async (client) => {
      const row = (
        await client.query<Row>(
          `SELECT ${COLUMNS} FROM agent.documents WHERE organization_id=$1 AND id=$3 AND ${READABLE} AND deleted_at IS NULL`,
          [input.organizationId, input.userId, input.id],
        )
      ).rows[0];
      return row ? map(row) : null;
    });
  }
  findByContentHash(
    input: Parameters<AgentDocumentRepository['findByContentHash']>[0],
  ) {
    return this.scope(input, async (client) => {
      const row = (
        await client.query<Row>(
          `SELECT ${COLUMNS} FROM agent.documents WHERE organization_id=$1 AND content_hash=$3 AND ${READABLE} AND deleted_at IS NULL`,
          [input.organizationId, input.userId, input.contentHash],
        )
      ).rows[0];
      return row ? map(row) : null;
    });
  }
  create(input: Parameters<AgentDocumentRepository['create']>[0]) {
    return this.scope(input, async (client) => {
      const row = (
        await client.query<Row>(
          `INSERT INTO agent.documents(id,organization_id,owner_user_id,filename,content_type,visibility,content_hash,storage_key,source_url,extraction_provider) VALUES($1,$2,$3,$4,$5,$6::agent.visibility,$7,$8,$9,$10) RETURNING ${COLUMNS}`,
          [
            input.id,
            input.organizationId,
            input.userId,
            input.filename,
            input.contentType,
            input.visibility,
            input.contentHash,
            input.storageKey,
            input.sourceUrl ?? null,
            input.extractionProvider ?? null,
          ],
        )
      ).rows[0];
      if (!row) throw new Error('failed to create document');
      return map(row);
    });
  }
  setIndexStatus(
    input: Parameters<AgentDocumentRepository['setIndexStatus']>[0],
  ) {
    return this.scope(input, async (client) => {
      await client.query(
        `UPDATE agent.documents SET index_status=$3::agent.index_status,rag_document_id=COALESCE($4,rag_document_id),index_error=$5,rag_part_ids=COALESCE($6::uuid[],rag_part_ids) WHERE organization_id=$1 AND id=$2`,
        [
          input.organizationId,
          input.id,
          input.status,
          input.ragDocumentId ?? null,
          input.error ?? null,
          input.ragPartIds ?? null,
        ],
      );
    });
  }
  review(input: Parameters<AgentDocumentRepository['review']>[0]) {
    return this.scope(
      input,
      async (client) =>
        (
          await client.query(
            `UPDATE agent.documents SET review_status=$3,reviewed_by=$4,reviewed_at=now(),review_reason=$5 WHERE organization_id=$1 AND id=$2 AND review_status='PENDING' AND deleted_at IS NULL`,
            [
              input.organizationId,
              input.id,
              input.decision,
              input.userId,
              input.reason,
            ],
          )
        ).rowCount > 0,
    );
  }
  remove(input: Parameters<AgentDocumentRepository['remove']>[0]) {
    return this.scope(
      input,
      async (client) =>
        (
          await client.query(
            `UPDATE agent.documents SET deleted_at=now(),index_status='DELETED' WHERE organization_id=$1 AND id=$2 AND deleted_at IS NULL`,
            [input.organizationId, input.id],
          )
        ).rowCount > 0,
    );
  }
  private scope<T>(
    input: { userId: string; accountRole: AccountRole; organizationId: string },
    operation: (client: RawSqlClient) => Promise<T>,
  ) {
    return this.database.runAsTenant(
      input.userId,
      input.accountRole,
      input.organizationId,
      operation,
    );
  }
}
function map(row: Row): AgentDocument {
  return {
    id: row.id,
    filename: row.filename,
    contentType: row.content_type,
    visibility: row.visibility,
    contentHash: row.content_hash,
    storageKey: row.storage_key,
    ragDocumentId: row.rag_document_id,
    ragPartIds: row.rag_part_ids,
    indexStatus: row.index_status,
    indexError: row.index_error,
    ownerUserId: row.owner_user_id,
    sourceUrl: row.source_url,
    extractionProvider: row.extraction_provider,
    reviewStatus: row.review_status,
    reviewedBy: row.reviewed_by,
    reviewedAt: row.reviewed_at ? iso(row.reviewed_at) : null,
    reviewReason: row.review_reason,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}
function iso(value: Date | string) {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}
