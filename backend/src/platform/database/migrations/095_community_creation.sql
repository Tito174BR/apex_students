-- Aluno cria comunidade (BR-SOCIAL-015). Antes o catálogo era só por serviço (migration 004);
-- agora quem está logado insere comunidade em nome próprio (created_by = a própria conta). As
-- regras (limite por conta, texto, ícone) ficam no Core; alterar/excluir continua por serviço.
-- Aditivo: comunidades antigas ficam com created_by nulo.
ALTER TABLE social.communities
  ADD COLUMN created_by uuid REFERENCES identity.users(id) ON DELETE SET NULL;

CREATE INDEX communities_created_by_idx ON social.communities (created_by)
  WHERE created_by IS NOT NULL;

CREATE POLICY communities_create ON social.communities FOR INSERT
  WITH CHECK (social.is_authenticated() AND created_by = platform.current_user_id());
