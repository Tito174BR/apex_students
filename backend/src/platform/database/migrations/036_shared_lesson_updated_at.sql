-- A aula compartilhada vale 30 dias; depois disso a próxima conta regera (BR-STUDY-013).
ALTER TABLE learning.shared_study_content
  ADD COLUMN IF NOT EXISTS lesson_updated_at timestamptz;
UPDATE learning.shared_study_content
   SET lesson_updated_at = updated_at
 WHERE lesson_pages IS NOT NULL AND lesson_updated_at IS NULL;
-- Só assunto do catálogo é compartilhado: apaga o que veio de material pessoal (chaves `p:` antigas
-- e `personal:` de testes locais), que qualquer conta logada poderia ler.
DELETE FROM learning.shared_study_content WHERE topic_key NOT LIKE 'c:%';
