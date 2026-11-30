-- Conteúdo de estudo compartilhado entre contas (BR-STUDY-013): o banco de até 20 perguntas e a
-- aula em páginas que a IA gerou para um assunto ficam aqui, sem identificar quem os pediu. O
-- próximo aluno do mesmo assunto sorteia as perguntas e abre a aula sem gastar IA nem coração.
-- A aula pode ser trocada por uma versão melhor no futuro (`version`). Tabela nova e aditiva.
CREATE TABLE learning.shared_study_content (
  topic_key text PRIMARY KEY CHECK (char_length(topic_key) BETWEEN 3 AND 400),
  topic_title text NOT NULL CHECK (char_length(topic_title) BETWEEN 1 AND 200),
  questions jsonb NOT NULL CHECK (jsonb_typeof(questions) = 'array'),
  lesson_pages jsonb CHECK (lesson_pages IS NULL OR jsonb_typeof(lesson_pages) = 'array'),
  checks jsonb CHECK (checks IS NULL OR jsonb_typeof(checks) = 'array'),
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON learning.shared_study_content TO app_runtime;

ALTER TABLE learning.shared_study_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.shared_study_content FORCE ROW LEVEL SECURITY;

-- Qualquer conta autenticada lê e contribui; quem pediu não fica registrado (nada a apagar com a conta).
CREATE POLICY shared_study_content_read ON learning.shared_study_content
  FOR SELECT USING (platform.current_user_id() IS NOT NULL);
CREATE POLICY shared_study_content_insert ON learning.shared_study_content
  FOR INSERT WITH CHECK (platform.current_user_id() IS NOT NULL);
CREATE POLICY shared_study_content_update ON learning.shared_study_content
  FOR UPDATE USING (platform.current_user_id() IS NOT NULL)
  WITH CHECK (platform.current_user_id() IS NOT NULL);
