import type { CatalogImportRepository } from '../../core/ports/catalog-import-repository.js';
import { validateCatalogImport } from '../../core/content/catalog-import.js';
import {
  type RawSqlClient,
  RlsDatabaseContext,
} from '../../platform/database/rls-database-context.js';

export class PostgresCatalogImportRepository implements CatalogImportRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  submit(
    input: Parameters<CatalogImportRepository['submit']>[0],
  ): Promise<{ id: string; status: 'REVIEW' }> {
    return this.database.runAsUser(input.userId, input.role, async (client) => {
      const source = await client.query<{ id: string }>(
        `INSERT INTO content.sources
             (url, title, authority, status, checksum, discovered_by,
              fetched_at, analyzed_at, metadata)
           VALUES ($1, $2, $3, 'REVIEW', $4, $5, now(), now(), $6::jsonb)
           ON CONFLICT (url, checksum) WHERE checksum IS NOT NULL DO UPDATE
             SET title = EXCLUDED.title,
                 authority = EXCLUDED.authority,
                 metadata = content.sources.metadata || EXCLUDED.metadata,
                 updated_at = now()
           RETURNING id`,
        [
          input.proposal.source.url,
          input.proposal.source.title,
          input.proposal.source.authority,
          input.checksum,
          input.userId,
          JSON.stringify({
            provenance: input.proposal.provenance,
            researcher: input.proposal.researcher,
          }),
        ],
      );
      const sourceId = source.rows[0]?.id;
      if (!sourceId) throw new Error('failed to persist content source');

      // Mesmo conteúdo já na fila: devolve a proposta existente. O upsert acima trava a linha da
      // fonte até o commit, então dois envios simultâneos do mesmo arquivo não passam juntos.
      const pending = await client.query<{ id: string }>(
        `SELECT id FROM content.catalog_imports
         WHERE source_id = $1 AND status = 'REVIEW'
         ORDER BY created_at ASC LIMIT 1`,
        [sourceId],
      );
      if (pending.rows[0]) return { id: pending.rows[0].id, status: 'REVIEW' };

      const document = await client.query<{ id: string }>(
        `INSERT INTO content.documents
             (source_id, storage_key, content_type, byte_size, extracted_text)
           VALUES ($1, $2, 'application/json', $3, $4)
           RETURNING id`,
        [
          sourceId,
          input.storageKey,
          input.byteSize,
          JSON.stringify(input.proposal),
        ],
      );
      const documentId = document.rows[0]?.id;
      if (!documentId) throw new Error('failed to persist catalog document');
      await client.query(
        `INSERT INTO content.chunks (document_id, ordinal, body, token_count, metadata)
         VALUES ($1, 0, $2, NULL, $3::jsonb)`,
        [
          documentId,
          JSON.stringify(input.proposal),
          JSON.stringify({ kind: 'STRUCTURED_CATALOG_IMPORT' }),
        ],
      );
      await client.query(
        `INSERT INTO content.catalog_imports
             (id, source_id, researcher, payload, status, submitted_by)
           VALUES ($1, $2, $3, $4::jsonb, 'REVIEW', $5)`,
        [
          input.id,
          sourceId,
          input.proposal.researcher,
          JSON.stringify(input.proposal),
          input.userId,
        ],
      );
      return { id: input.id, status: 'REVIEW' };
    });
  }

  listForReview(
    input: Parameters<CatalogImportRepository['listForReview']>[0],
  ): ReturnType<CatalogImportRepository['listForReview']> {
    return this.database.runAsUser(input.userId, input.role, async (client) => {
      const result = await client.query<{
        id: string;
        status: string;
        submitted_by: string;
        reviewed_by: string | null;
        created_at: Date;
        reviewed_at: Date | null;
        review_notes: string | null;
        payload: unknown;
        total: string;
      }>(
        `SELECT id, status, submitted_by, reviewed_by, created_at,
                reviewed_at, review_notes, payload,
                count(*) OVER () AS total
         FROM content.catalog_imports
         WHERE status = $1
           AND ($2::text IS NULL OR translate(lower(concat_ws(' ',
                 payload #>> '{program,code}', payload #>> '{program,name}',
                 payload #>> '{program,goal}', payload #>> '{source,title}',
                 (SELECT string_agg(s ->> 'name', ' ')
                  FROM jsonb_array_elements(payload -> 'subjects') s))),
                 $5, $6) LIKE $2 ESCAPE '\\')
         ORDER BY created_at ASC, id ASC
         LIMIT $3 OFFSET $4`,
        [
          input.status,
          input.search === null ? null : `%${escapeLike(input.search)}%`,
          input.limit,
          input.offset,
          ACCENTED,
          PLAIN,
        ],
      );
      return {
        total: Number(result.rows[0]?.total ?? 0),
        items: result.rows.map((row) => ({
          id: row.id,
          status: row.status,
          submittedBy: row.submitted_by,
          reviewedBy: row.reviewed_by,
          createdAt: row.created_at.toISOString(),
          reviewedAt: row.reviewed_at?.toISOString() ?? null,
          reviewNotes: row.review_notes,
          proposal: validateCatalogImport(row.payload),
        })),
      };
    });
  }

  findForReview(
    input: Parameters<CatalogImportRepository['findForReview']>[0],
  ): Promise<{
    id: string;
    submittedBy: string;
    status: string;
    proposal: ReturnType<typeof validateCatalogImport>;
  } | null> {
    return this.database.runAsUser(input.userId, input.role, async (client) => {
      const result = await client.query<{
        id: string;
        submitted_by: string;
        status: string;
        payload: unknown;
      }>(
        `SELECT id, submitted_by, status, payload
         FROM content.catalog_imports
         WHERE id = $1`,
        [input.id],
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        submittedBy: row.submitted_by,
        status: row.status,
        proposal: validateCatalogImport(row.payload),
      };
    });
  }

  review(
    input: Parameters<CatalogImportRepository['review']>[0],
  ): Promise<{ id: string; status: 'APPROVED' | 'REJECTED' }> {
    return this.database.runAsUser(input.userId, input.role, async (client) => {
      const locked = await client.query<{
        source_id: string;
        submitted_by: string;
        status: string;
        payload: unknown;
      }>(
        `SELECT source_id, submitted_by, status, payload
         FROM content.catalog_imports
         WHERE id = $1
         FOR UPDATE`,
        [input.id],
      );
      const row = locked.rows[0];
      if (!row) throw new Error('catalog import not found');
      if (row.status !== 'REVIEW') {
        throw new Error('catalog import was already reviewed');
      }

      const proposal = validateCatalogImport(row.payload);
      if (input.decision === 'APPROVED') {
        await this.materialize(client, {
          importId: input.id,
          sourceId: row.source_id,
          proposal,
        });
        await client.query(
          `UPDATE content.sources
           SET status = 'APPROVED', approved_at = now(), approved_by = $2,
               updated_at = now()
           WHERE id = $1`,
          [row.source_id, input.userId],
        );
      } else {
        await client.query(
          `UPDATE content.sources
           SET status = 'REJECTED', updated_at = now()
           WHERE id = $1 AND status <> 'APPROVED'`,
          [row.source_id],
        );
      }

      await client.query(
        `UPDATE content.catalog_imports
         SET status = $2, reviewed_by = $3, reviewed_at = now(), review_notes = $4
         WHERE id = $1`,
        [input.id, input.decision, input.userId, input.notes],
      );
      return { id: input.id, status: input.decision };
    });
  }

  private async materialize(
    client: RawSqlClient,
    input: {
      importId: string;
      sourceId: string;
      proposal: ReturnType<typeof validateCatalogImport>;
    },
  ): Promise<void> {
    const { program } = input.proposal;
    if (program.examBlueprintId) {
      const blueprint = await client.query(
        `SELECT 1
         FROM exam.blueprints b
         JOIN content.sources official
           ON official.id = b.official_source_id
          AND official.status = 'APPROVED'
         WHERE b.id = $1
           AND b.valid_from <= current_date
           AND (b.valid_until IS NULL OR b.valid_until >= current_date)`,
        [program.examBlueprintId],
      );
      if (!blueprint.rowCount) {
        throw new Error('exam blueprint is not current and approved');
      }
    }
    const blueprintId =
      program.examBlueprintId ??
      (program.examBlueprint
        ? await this.createBlueprint(
            client,
            program.examBlueprint,
            input.sourceId,
          )
        : null);
    // Blueprint novo nasce desta fonte OFFICIAL: o escopo é o próprio proposto.
    const newBlueprint = program.examBlueprint ? blueprintId : null;
    if (program.isDefault) {
      await client.query(
        `UPDATE catalog.programs SET is_default = false
         WHERE goal = $1 AND is_default`,
        [program.goal],
      );
    }
    const persistedProgram = await client.query<{ id: string }>(
      `INSERT INTO catalog.programs
         (code, name, goal, level, group_name, area, source_id,
          catalog_import_id, exam_blueprint_id, active, is_default, coverage)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, $10, $11)
       ON CONFLICT (code) DO UPDATE SET
         name = EXCLUDED.name,
         goal = EXCLUDED.goal,
         level = EXCLUDED.level,
         group_name = EXCLUDED.group_name,
         area = EXCLUDED.area,
         source_id = EXCLUDED.source_id,
         catalog_import_id = EXCLUDED.catalog_import_id,
         exam_blueprint_id = EXCLUDED.exam_blueprint_id,
         active = true,
         is_default = EXCLUDED.is_default,
         coverage = EXCLUDED.coverage,
         updated_at = now()
       RETURNING id`,
      [
        program.code,
        program.name,
        program.goal,
        program.level ?? null,
        program.group ?? null,
        program.area ?? null,
        input.sourceId,
        input.importId,
        blueprintId,
        program.isDefault,
        program.coverage ?? 'COMPLETE',
      ],
    );
    const programId = persistedProgram.rows[0]?.id;
    if (!programId) throw new Error('failed to publish catalog program');
    await client.query(
      `DELETE FROM catalog.program_topics WHERE program_id = $1`,
      [programId],
    );
    await client.query(
      `DELETE FROM catalog.program_subjects WHERE program_id = $1`,
      [programId],
    );

    let topicOrder = 0;
    for (const [subjectOrder, subject] of input.proposal.subjects.entries()) {
      const persistedSubject = await client.query<{ id: string }>(
        `INSERT INTO catalog.subjects (code, name, active)
         VALUES ($1, $2, true)
         ON CONFLICT (code) DO UPDATE
           SET name = EXCLUDED.name, active = true, updated_at = now()
         RETURNING id`,
        [subject.code, subject.name],
      );
      const subjectId = persistedSubject.rows[0]?.id;
      if (!subjectId) throw new Error('failed to publish catalog subject');
      if (newBlueprint) {
        await client.query(
          `INSERT INTO exam.blueprint_subjects (blueprint_id, subject_id)
           VALUES ($1, $2)`,
          [newBlueprint, subjectId],
        );
      } else if (program.examBlueprintId) {
        const enabled = await client.query(
          `SELECT 1 FROM exam.blueprint_subjects
           WHERE blueprint_id = $1 AND subject_id = $2`,
          [program.examBlueprintId, subjectId],
        );
        if (!enabled.rowCount) {
          throw new Error('subject is outside the approved Exam Blueprint');
        }
      }
      await client.query(
        `INSERT INTO catalog.program_subjects
           (program_id, subject_id, subject_order)
         VALUES ($1, $2, $3)`,
        [programId, subjectId, subjectOrder],
      );
      for (const topic of subject.topics) {
        const persistedTopic = await client.query<{ id: string }>(
          `INSERT INTO catalog.topics (subject_id, code, name, active)
           VALUES ($1, $2, $3, true)
           ON CONFLICT (subject_id, code) DO UPDATE
             SET name = EXCLUDED.name, active = true, updated_at = now()
           RETURNING id`,
          [subjectId, topic.code, topic.name],
        );
        const topicId = persistedTopic.rows[0]?.id;
        if (!topicId) throw new Error('failed to publish catalog topic');
        if (newBlueprint) {
          await client.query(
            `INSERT INTO exam.blueprint_topics (blueprint_id, topic_id)
             VALUES ($1, $2)`,
            [newBlueprint, topicId],
          );
        } else if (program.examBlueprintId) {
          const enabled = await client.query(
            `SELECT 1 FROM exam.blueprint_topics
             WHERE blueprint_id = $1 AND topic_id = $2`,
            [program.examBlueprintId, topicId],
          );
          if (!enabled.rowCount) {
            throw new Error('topic is outside the approved Exam Blueprint');
          }
        }
        await client.query(
          `INSERT INTO catalog.program_topics
             (program_id, topic_id, topic_order, possible)
           VALUES ($1, $2, $3, $4)`,
          [programId, topicId, topicOrder++, topic.possible === true],
        );
        for (const concept of topic.concepts ?? []) {
          await client.query(
            `INSERT INTO catalog.concepts
               (topic_id, code, name, description, active)
             VALUES ($1, $2, $3, $4, true)
             ON CONFLICT (topic_id, code) DO UPDATE SET
               name = EXCLUDED.name,
               description = EXCLUDED.description,
               active = true,
               updated_at = now()`,
            [topicId, concept.code, concept.name, concept.description ?? null],
          );
        }
      }
    }
    // Objetivo de estudo do programa (migration 013), na mesma transação.
    await client.query('SELECT learning.sync_program_objective($1)', [
      programId,
    ]);
  }

  private async createBlueprint(
    client: RawSqlClient,
    blueprint: NonNullable<
      ReturnType<typeof validateCatalogImport>['program']['examBlueprint']
    >,
    officialSourceId: string,
  ): Promise<string> {
    const exam = await client.query<{ id: string }>(
      `INSERT INTO exam.exams (code, name, active)
       VALUES ($1, $2, true)
       ON CONFLICT (code) DO UPDATE
         SET name = EXCLUDED.name, active = true, updated_at = now()
       RETURNING id`,
      [blueprint.examCode, blueprint.examName],
    );
    const examId = exam.rows[0]?.id;
    if (!examId) throw new Error('failed to publish exam');
    // Reimportar a mesma edição cria nova versão; versões antigas ficam auditáveis.
    const created = await client.query<{ id: string }>(
      `INSERT INTO exam.blueprints
         (exam_id, edition, version, official_source_id,
          valid_from, valid_until, published_at)
       SELECT $1, $2, COALESCE(MAX(version), 0) + 1, $3, $4, $5, now()
       FROM exam.blueprints
       WHERE exam_id = $1 AND edition = $2
       RETURNING id`,
      [
        examId,
        blueprint.edition,
        officialSourceId,
        blueprint.validFrom,
        blueprint.validUntil ?? null,
      ],
    );
    const blueprintId = created.rows[0]?.id;
    if (!blueprintId) throw new Error('failed to publish exam blueprint');
    return blueprintId;
  }
}

// Mesma dobra de foldForSearch (Core) para as letras do português; sem extensão unaccent.
const ACCENTED = 'áàâãäéèêëíìîïóòôõöúùûüç';
const PLAIN = 'aaaaaeeeeiiiiooooouuuuc';

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
