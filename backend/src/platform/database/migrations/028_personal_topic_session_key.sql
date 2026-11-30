-- Sessão de estudo completa em assunto pessoal (BR-PERSONAL-006): com questões, o mesmo envio
-- repetido (rede caiu, clique duplo) não pode contar duas vezes. Guarda a chave da última
-- sessão aplicada; imagem antiga em rollback ignora a coluna.
ALTER TABLE learning.personal_topics
  ADD COLUMN last_session_key uuid;
