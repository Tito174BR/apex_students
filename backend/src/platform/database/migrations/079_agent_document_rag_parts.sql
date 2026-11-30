-- Documento grande vai ao RAG em partes, cada uma com id próprio, porque o /ingest
-- substitui tudo o que existe com o mesmo id (BR-CONTENT-009). A lista guarda os ids
-- para recuperar e apagar todas as partes. Vazia = documento antigo, indexado só
-- com o próprio id; imagem antiga em rollback ignora a coluna.
ALTER TABLE agent.documents
  ADD COLUMN rag_part_ids uuid[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(rag_part_ids) <= 200);
