-- Flashcards do estudante (BR-STUDY-008 a 010). O limite diário por plano e o
-- agendamento das revisões ficam em core/study/flashcards.ts; aqui só o estado.

CREATE TABLE learning.flashcards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  front text NOT NULL CHECK (char_length(front) BETWEEN 1 AND 300),
  back text NOT NULL CHECK (char_length(back) BETWEEN 1 AND 1000),
  topic_id text CHECK (topic_id IS NULL OR char_length(topic_id) <= 200),
  discipline text CHECK (discipline IS NULL OR char_length(discipline) <= 200),
  box smallint NOT NULL DEFAULT 0 CHECK (box BETWEEN 0 AND 4),
  reviews integer NOT NULL DEFAULT 0 CHECK (reviews >= 0),
  lapses integer NOT NULL DEFAULT 0 CHECK (lapses >= 0),
  due_at timestamptz NOT NULL DEFAULT now(),
  last_reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX flashcards_user_due_idx ON learning.flashcards (user_id, due_at);
CREATE INDEX flashcards_user_created_idx ON learning.flashcards (user_id, created_at DESC);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON learning.flashcards
  FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();

-- Quantos cartões a conta criou em cada dia (data civil de São Paulo). Fica à
-- parte para que excluir um cartão não devolva saldo e burle o limite diário.
CREATE TABLE learning.flashcard_daily_usage (
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  created integer NOT NULL DEFAULT 0 CHECK (created >= 0),
  PRIMARY KEY (user_id, day)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON learning.flashcards TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON learning.flashcard_daily_usage TO app_runtime;

ALTER TABLE learning.flashcards ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.flashcards FORCE ROW LEVEL SECURITY;

ALTER TABLE learning.flashcard_daily_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.flashcard_daily_usage FORCE ROW LEVEL SECURITY;

CREATE POLICY flashcard_daily_usage_owner ON learning.flashcard_daily_usage
  USING (user_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());

CREATE POLICY flashcards_owner ON learning.flashcards
  USING (user_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());
