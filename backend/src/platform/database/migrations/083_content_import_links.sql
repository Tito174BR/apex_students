-- Apagar uma importação desfaz o que ela trouxe (BR-IMPORT-007): guarda quais assuntos do
-- catálogo ela somou à trilha e em qual objetivo (antes só a contagem), e o documento do
-- Agent de onde veio, quando veio de lá (BR-IMPORT-008). Imagem antiga em rollback ignora
-- as colunas novas.
ALTER TABLE learning.content_imports
  ADD COLUMN added_topic_ids uuid[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(added_topic_ids) <= 200),
  ADD COLUMN applied_objective_id uuid
    REFERENCES learning.student_objectives(id) ON DELETE SET NULL,
  ADD COLUMN agent_document_id uuid
    REFERENCES agent.documents(id) ON DELETE SET NULL;

CREATE INDEX content_imports_agent_document_idx
  ON learning.content_imports (user_id, agent_document_id, created_at DESC)
  WHERE agent_document_id IS NOT NULL;
