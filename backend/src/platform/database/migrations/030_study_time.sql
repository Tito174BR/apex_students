-- Tempo de estudo do passo a passo (BR-STUDY-011): quanto a conta estudou desde a última
-- recarga e quando estudou pela última vez (3 horas sem estudar recarrega). Os pulsos vêm da
-- página de estudo; o servidor limita cada pulso ao tempo de relógio.
CREATE TABLE learning.study_time (
  user_id uuid PRIMARY KEY REFERENCES identity.users(id) ON DELETE CASCADE,
  used_seconds integer NOT NULL DEFAULT 0 CHECK (used_seconds >= 0),
  last_activity_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON learning.study_time
  FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();

GRANT SELECT, INSERT, UPDATE ON learning.study_time TO app_runtime;

ALTER TABLE learning.study_time ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.study_time FORCE ROW LEVEL SECURITY;

CREATE POLICY study_time_owner ON learning.study_time
  USING (user_id = platform.current_user_id())
  WITH CHECK (user_id = platform.current_user_id());
