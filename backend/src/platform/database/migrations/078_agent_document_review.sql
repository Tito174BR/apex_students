-- Documento compartilhado com a organização só entra no índice do RAG depois
-- de revisão humana de um OWNER/ADMIN que não seja quem enviou (BR-CONTENT-008,
-- ADR 011). PRIVATE continua sendo material do próprio aluno, sem revisão.

ALTER TABLE agent.documents
  ADD COLUMN review_status text NOT NULL DEFAULT 'NOT_REQUIRED'
    CHECK (review_status IN ('NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED')),
  ADD COLUMN reviewed_by uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  ADD COLUMN reviewed_at timestamptz,
  ADD COLUMN review_reason text CHECK (review_reason IS NULL OR char_length(review_reason) <= 500);

-- Documentos compartilhados antes desta regra voltam para revisão; nada é
-- aprovado retroativamente.
UPDATE agent.documents SET review_status = 'PENDING' WHERE visibility = 'ORGANIZATION';

ALTER TABLE agent.documents
  ADD CONSTRAINT agent_documents_review_matches_visibility
    CHECK ((visibility = 'PRIVATE') = (review_status = 'NOT_REQUIRED')),
  ADD CONSTRAINT agent_documents_review_decided
    CHECK ((review_status IN ('APPROVED', 'REJECTED')) = (reviewed_at IS NOT NULL));

CREATE INDEX agent_documents_review_pending_idx
  ON agent.documents (organization_id, created_at)
  WHERE review_status = 'PENDING' AND deleted_at IS NULL;

-- O banco garante o estado inicial e quem pode decidir, inclusive para uma
-- imagem antiga em rollback que não conhece as colunas novas.
CREATE FUNCTION agent.guard_document_review() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.review_status := CASE WHEN NEW.visibility = 'ORGANIZATION' THEN 'PENDING' ELSE 'NOT_REQUIRED' END;
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
    NEW.review_reason := NULL;
    RETURN NEW;
  END IF;
  IF NEW.visibility IS DISTINCT FROM OLD.visibility THEN
    RAISE EXCEPTION 'document visibility is immutable' USING ERRCODE = '42501';
  END IF;
  IF (NEW.review_status, NEW.reviewed_at, NEW.review_reason)
     IS NOT DISTINCT FROM (OLD.review_status, OLD.reviewed_at, OLD.review_reason) THEN
    -- Só o ON DELETE SET NULL da conta revisora pode mexer em reviewed_by sozinho.
    IF NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by AND NEW.reviewed_by IS NOT NULL THEN
      RAISE EXCEPTION 'invalid document review' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.review_status <> 'PENDING'
     OR NEW.review_status NOT IN ('APPROVED', 'REJECTED')
     OR NEW.reviewed_at IS NULL
     OR NEW.reviewed_by IS DISTINCT FROM platform.current_user_id()
     OR NEW.reviewed_by = OLD.owner_user_id
     OR platform.current_org_role() NOT IN ('OWNER', 'ADMIN') THEN
    RAISE EXCEPTION 'invalid document review' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER guard_agent_document_review
  BEFORE INSERT OR UPDATE ON agent.documents
  FOR EACH ROW EXECUTE FUNCTION agent.guard_document_review();

COMMENT ON COLUMN agent.documents.review_status IS
  'NOT_REQUIRED (PRIVATE) | PENDING | APPROVED | REJECTED. Só PRIVATE ou APPROVED vai para o índice do apex-rag.';
