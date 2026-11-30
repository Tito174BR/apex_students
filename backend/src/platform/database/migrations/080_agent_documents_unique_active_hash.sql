-- Remover documento é soft delete (deleted_at), mas o UNIQUE(organization_id, content_hash)
-- da 014 contava as linhas apagadas: reenviar o mesmo arquivo depois de removê-lo dava
-- "arquivo já enviado". A unicidade passa a valer só entre documentos ativos. O nome do
-- índice mantém "content_hash", que é o que isDuplicateDocument procura (imagem antiga em
-- rollback continua mapeando a violação).
ALTER TABLE agent.documents
  DROP CONSTRAINT documents_organization_id_content_hash_key;

CREATE UNIQUE INDEX agent_documents_org_content_hash_active_uq
  ON agent.documents(organization_id, content_hash)
  WHERE deleted_at IS NULL;
