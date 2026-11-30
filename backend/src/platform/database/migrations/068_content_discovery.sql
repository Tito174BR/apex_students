BEGIN;

ALTER TABLE agent.documents
  ADD COLUMN IF NOT EXISTS source_url text,
  ADD COLUMN IF NOT EXISTS extraction_provider text;

CREATE INDEX IF NOT EXISTS agent_documents_source_url_idx
  ON agent.documents (organization_id, source_url)
  WHERE source_url IS NOT NULL AND deleted_at IS NULL;

COMMENT ON COLUMN agent.documents.source_url IS
  'Public HTTPS source URL used to create the stored document; never used as authorization evidence.';
COMMENT ON COLUMN agent.documents.extraction_provider IS
  'Server-side extraction provider that produced the stored document.';

COMMIT;
