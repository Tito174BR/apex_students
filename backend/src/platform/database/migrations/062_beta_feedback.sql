-- Feedback do beta (BR-BETA-001). Cada pessoa grava e lê o próprio; quem triar
-- (painel de admin, ainda não existe) lê pelo papel privilegiado. Excluir a conta
-- apaga o feedback junto.

CREATE TABLE platform.feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('bug', 'sugestao', 'elogio', 'outro')),
  message text NOT NULL CHECK (char_length(message) BETWEEN 5 AND 2000),
  page text CHECK (page IS NULL OR char_length(page) <= 200),
  user_agent text CHECK (user_agent IS NULL OR char_length(user_agent) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX feedback_created_idx ON platform.feedback (created_at DESC);
CREATE INDEX feedback_user_idx ON platform.feedback (user_id, created_at DESC);

GRANT USAGE ON SCHEMA platform TO app_runtime;
GRANT SELECT, INSERT ON platform.feedback TO app_runtime;
ALTER TABLE platform.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.feedback FORCE ROW LEVEL SECURITY;
CREATE POLICY feedback_owner_read ON platform.feedback FOR SELECT
  USING (user_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY feedback_owner_insert ON platform.feedback FOR INSERT
  WITH CHECK (user_id = platform.current_user_id());
