import type { KnowledgeRepository } from '../../core/ports/knowledge-repository.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

export class PostgresKnowledgeRepository implements KnowledgeRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  submit(
    input: Parameters<KnowledgeRepository['submit']>[0],
  ): Promise<{ id: string; status: 'REVIEW' }> {
    return this.database.runAsUser(input.userId, input.role, async (client) => {
      const sourceUrl =
        input.metadata.sourceUrl ?? `urn:kairya:sha256:${input.checksum}`;
      const source = await client.query<{ id: string }>(
        `INSERT INTO content.sources
           (url, title, authority, status, checksum, discovered_by,
            fetched_at, analyzed_at, metadata)
         VALUES ($1, $2, $3, 'REVIEW', $4, $5, now(), now(), $6::jsonb)
         ON CONFLICT (url, checksum) WHERE checksum IS NOT NULL DO NOTHING
         RETURNING id`,
        [
          sourceUrl,
          input.metadata.title,
          input.metadata.authority,
          input.checksum,
          input.userId,
          JSON.stringify({
            provenance: 'HUMAN_RESEARCH',
            researcher: input.metadata.researcher,
            kind: 'KNOWLEDGE_DOCUMENT',
          }),
        ],
      );
      const sourceId = source.rows[0]?.id;
      if (!sourceId) {
        throw new Error('this exact knowledge document was already submitted');
      }

      const document = await client.query<{ id: string }>(
        `INSERT INTO content.documents
           (source_id, storage_key, content_type, byte_size, extracted_text)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [
          sourceId,
          input.storageKey,
          input.contentType,
          input.byteSize,
          input.extractedText,
        ],
      );
      const documentId = document.rows[0]?.id;
      if (!documentId) throw new Error('failed to persist knowledge document');

      for (const [ordinal, body] of input.chunks.entries()) {
        await client.query(
          `INSERT INTO content.chunks
             (document_id, ordinal, body, token_count, metadata)
           VALUES ($1, $2, $3, $4, $5::jsonb)`,
          [
            documentId,
            ordinal,
            body,
            approximateTokens(body),
            JSON.stringify({ kind: 'KNOWLEDGE_DOCUMENT' }),
          ],
        );
      }

      await client.query(
        `INSERT INTO content.knowledge_imports
           (id, source_id, document_id, researcher, status, submitted_by)
         VALUES ($1, $2, $3, $4, 'REVIEW', $5)`,
        [
          input.id,
          sourceId,
          documentId,
          input.metadata.researcher,
          input.userId,
        ],
      );
      return { id: input.id, status: 'REVIEW' };
    });
  }

  listForReview(
    input: Parameters<KnowledgeRepository['listForReview']>[0],
  ): ReturnType<KnowledgeRepository['listForReview']> {
    return this.database.runAsUser(input.userId, input.role, async (client) => {
      const result = await client.query<{
        id: string;
        title: string;
        status: string;
        submitted_by: string;
        reviewed_by: string | null;
        created_at: Date | string;
        reviewed_at: Date | string | null;
        review_notes: string | null;
      }>(
        `SELECT ki.id, s.title, ki.status, ki.submitted_by, ki.reviewed_by,
                ki.created_at, ki.reviewed_at, ki.review_notes
           FROM content.knowledge_imports ki
           JOIN content.sources s ON s.id = ki.source_id
          WHERE ki.status = $1
          ORDER BY ki.created_at ASC
          LIMIT 100`,
        [input.status],
      );
      return result.rows.map((row) => ({
        id: row.id,
        title: row.title,
        status: row.status,
        submittedBy: row.submitted_by,
        reviewedBy: row.reviewed_by,
        createdAt: iso(row.created_at),
        reviewedAt: row.reviewed_at ? iso(row.reviewed_at) : null,
        reviewNotes: row.review_notes,
      }));
    });
  }

  findForReview(
    input: Parameters<KnowledgeRepository['findForReview']>[0],
  ): ReturnType<KnowledgeRepository['findForReview']> {
    return this.database.runAsUser(input.userId, input.role, async (client) => {
      const result = await client.query<{
        id: string;
        submitted_by: string;
        status: string;
      }>(
        `SELECT id, submitted_by, status
           FROM content.knowledge_imports
          WHERE id = $1`,
        [input.id],
      );
      const row = result.rows[0];
      return row
        ? { id: row.id, submittedBy: row.submitted_by, status: row.status }
        : null;
    });
  }

  review(
    input: Parameters<KnowledgeRepository['review']>[0],
  ): ReturnType<KnowledgeRepository['review']> {
    return this.database.runAsUser(input.userId, input.role, async (client) => {
      const locked = await client.query<{
        source_id: string;
        status: string;
      }>(
        `SELECT source_id, status
           FROM content.knowledge_imports
          WHERE id = $1
          FOR UPDATE`,
        [input.id],
      );
      const row = locked.rows[0];
      if (!row) throw new Error('knowledge document not found');
      if (row.status !== 'REVIEW') {
        throw new Error('knowledge document was already reviewed');
      }
      await client.query(
        `UPDATE content.sources
            SET status = $2::content.source_status,
                approved_at = CASE WHEN $2::text = 'APPROVED' THEN now() ELSE NULL END,
                approved_by = CASE WHEN $2::text = 'APPROVED' THEN $3::uuid ELSE NULL END,
                updated_at = now()
          WHERE id = $1`,
        [row.source_id, input.decision, input.userId],
      );
      await client.query(
        `UPDATE content.knowledge_imports
            SET status = $2::content.source_status,
                reviewed_by = $3, reviewed_at = now(),
                review_notes = $4
          WHERE id = $1`,
        [input.id, input.decision, input.userId, input.notes],
      );
      return { id: input.id, status: input.decision };
    });
  }

  searchApproved(query: string, limit: number) {
    const terms = searchTerms(query);
    if (!terms.words.length) return Promise.resolve([]);
    return this.database.runAsService(async (client) => {
      const result = await client.query<{
        chunk_id: string;
        title: string;
        source_url: string;
        body: string;
      }>(
        `SELECT c.id AS chunk_id, s.title, s.url AS source_url, c.body
           FROM content.chunks c
           JOIN content.documents d ON d.id = c.document_id
           JOIN content.sources s ON s.id = d.source_id
          WHERE s.status = 'APPROVED'
            AND to_tsvector('portuguese', c.body)
                @@ websearch_to_tsquery('portuguese', $1)
            AND (SELECT count(*) FROM unnest($3::text[]) AS w
                  WHERE to_tsvector('portuguese', c.body)
                        @@ plainto_tsquery('portuguese', w)) >= $4
          ORDER BY ts_rank_cd(
                     to_tsvector('portuguese', c.body),
                     websearch_to_tsquery('portuguese', $1)
                   ) DESC,
                   c.id
          LIMIT $2`,
        [terms.query, limit, terms.words, terms.min],
      );
      return result.rows.map((row) => ({
        chunkId: row.chunk_id,
        title: row.title,
        sourceUrl: row.source_url,
        body: row.body,
      }));
    });
  }
}

const STOPWORDS = new Set(
  'para como com uma uns umas das dos nas nos pela pelo que por mais entre sobre sem seu sua seus suas são ate até'.split(
    ' ',
  ),
);

/**
 * "Disciplina + assunto" para a busca: casa por QUALQUER palavra (o `websearch_to_tsquery` exigia
 * todas e o catálogo ficava sem material), mas o trecho precisa ter palavras suficientes do assunto
 * (`min`: 1 de 1, 2 de 2, 60% a partir de 3). Sem esse piso, uma palavra genérica ("segurança") trazia
 * trecho de outro tema e o prompt mandava basear a resposta nele.
 */
export function searchTerms(text: string): {
  query: string;
  words: string[];
  min: number;
} {
  const found = text.match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  const words = [...new Set(found.map((word) => word.toLowerCase()))]
    .filter((word) => !STOPWORDS.has(word))
    .slice(0, 8);
  const min = words.length <= 2 ? words.length : Math.ceil(words.length * 0.6);
  return { query: words.join(' or '), words, min };
}

function approximateTokens(value: string): number {
  return Math.ceil(value.length / 4);
}

function iso(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}
