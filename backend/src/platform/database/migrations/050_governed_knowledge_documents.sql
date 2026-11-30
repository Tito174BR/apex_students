-- Uploaded research documents remain isolated until a human review approves
-- their source. Only APPROVED source chunks are eligible for RAG retrieval.

CREATE TABLE content.knowledge_imports (
  id uuid PRIMARY KEY,
  source_id uuid NOT NULL REFERENCES content.sources(id) ON DELETE CASCADE,
  document_id uuid NOT NULL UNIQUE REFERENCES content.documents(id) ON DELETE CASCADE,
  researcher text NOT NULL CHECK (char_length(trim(researcher)) BETWEEN 1 AND 120),
  status content.source_status NOT NULL DEFAULT 'REVIEW'
    CHECK (status IN ('REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED')),
  submitted_by uuid NOT NULL REFERENCES identity.users(id) ON DELETE RESTRICT,
  reviewed_by uuid REFERENCES identity.users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT knowledge_import_review_consistent CHECK (
    (status IN ('APPROVED', 'REJECTED') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
    OR status IN ('REVIEW', 'ARCHIVED')
  )
);

CREATE INDEX knowledge_imports_status_created_idx
  ON content.knowledge_imports (status, created_at);

CREATE TRIGGER set_knowledge_imports_updated_at BEFORE UPDATE
ON content.knowledge_imports FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();

ALTER TABLE content.knowledge_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE content.knowledge_imports FORCE ROW LEVEL SECURITY;

CREATE POLICY knowledge_imports_reviewer ON content.knowledge_imports
  USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'))
  WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));

GRANT SELECT, INSERT, UPDATE, DELETE ON content.knowledge_imports TO app_runtime;

COMMENT ON TABLE content.knowledge_imports IS
  'Human-submitted documents. Their chunks become eligible for RAG only after APPROVED review.';
