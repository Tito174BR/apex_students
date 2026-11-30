-- Estudo guiado (BR-STUDY-013): o questionário da primeira etapa fica no servidor, com o
-- gabarito. Assim o aluno não vê a resposta antes de responder, a correção é do servidor e o
-- reporte de questão usa o texto original gerado, não o que o navegador mandar. A aula gerada
-- fica guardada para não gastar IA de novo ao recarregar a página.
CREATE TABLE learning.study_quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  topic_id text NOT NULL CHECK (char_length(topic_id) BETWEEN 1 AND 200),
  topic_title text NOT NULL CHECK (char_length(topic_title) BETWEEN 1 AND 200),
  questions jsonb NOT NULL CHECK (jsonb_typeof(questions) = 'array'),
  answers jsonb,
  lesson text CHECK (lesson IS NULL OR char_length(lesson) <= 20000),
  created_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz
);

CREATE INDEX study_quizzes_user_idx ON learning.study_quizzes (user_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE ON learning.study_quizzes TO app_runtime;

ALTER TABLE learning.study_quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.study_quizzes FORCE ROW LEVEL SECURITY;

CREATE POLICY study_quizzes_owner ON learning.study_quizzes
  USING (user_id = platform.current_user_id())
  WITH CHECK (user_id = platform.current_user_id());
