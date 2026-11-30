-- Aula em páginas do estudo guiado (BR-STUDY-013): de 5 a 8 páginas com "pare e pense" e 3
-- perguntas de verificação no fim, em vez de um texto só (`lesson`, que fica para as aulas
-- antigas). Tudo fica gravado no questionário: o que a IA já gerou não é gerado de novo, e um
-- novo questionário do mesmo assunto da mesma conta copia perguntas, páginas e verificação sem
-- gastar IA nem coração. Colunas aditivas; imagem antiga em rollback ignora.
ALTER TABLE learning.study_quizzes
  ADD COLUMN lesson_pages jsonb
    CHECK (lesson_pages IS NULL OR jsonb_typeof(lesson_pages) = 'array'),
  ADD COLUMN checks jsonb
    CHECK (checks IS NULL OR jsonb_typeof(checks) = 'array'),
  ADD COLUMN check_answers jsonb;

-- Procura o questionário mais recente do assunto da conta (reaproveitamento).
CREATE INDEX study_quizzes_user_topic_idx
  ON learning.study_quizzes (user_id, topic_id, created_at DESC);
