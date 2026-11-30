-- Corações das questões geradas por IA (BR-AI-008). Guarda só o saldo e o
-- instante em que foi calculado; a recuperação é calculada na leitura por
-- core/subscription/question-hearts.ts.

CREATE TABLE ai.question_hearts (
  user_id uuid PRIMARY KEY REFERENCES identity.users(id) ON DELETE CASCADE,
  hearts integer NOT NULL CHECK (hearts >= 0 AND hearts <= 10),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON ai.question_hearts TO app_runtime;

ALTER TABLE ai.question_hearts ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai.question_hearts FORCE ROW LEVEL SECURITY;

CREATE POLICY question_hearts_owner ON ai.question_hearts
  USING (user_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());
