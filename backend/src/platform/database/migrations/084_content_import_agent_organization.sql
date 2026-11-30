-- Estudar assunto pessoal pela trilha usa trechos do documento do Agent de onde ele veio
-- (BR-PERSONAL-007): a recuperação no RAG precisa da organização do documento, que a
-- importação passa a guardar junto com o id. Importações antigas ficam com NULL e o estudo
-- usa só o material gravado do assunto.
ALTER TABLE learning.content_imports
  ADD COLUMN agent_organization_id uuid
    REFERENCES identity.organizations(id) ON DELETE SET NULL;
