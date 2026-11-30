-- Nome que o aluno dá ao documento levado para a trilha (BR-PERSONAL-008). `NULL` = o nome
-- padrão "Conteúdo pessoal". Coluna aditiva: imagem antiga em rollback ignora.
ALTER TABLE learning.content_imports
  ADD COLUMN personal_name text
    CHECK (personal_name IS NULL OR char_length(personal_name) BETWEEN 1 AND 60);
