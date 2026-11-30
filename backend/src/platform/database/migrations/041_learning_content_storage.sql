-- Product plans, persistent topic progress and governed catalog imports.

ALTER TABLE identity.users
  ADD COLUMN plan text NOT NULL DEFAULT 'free'
    CHECK (plan IN ('free', 'pro', 'apex'));

CREATE TABLE learning.topic_progress (
  student_id uuid NOT NULL REFERENCES identity.student_profiles(user_id) ON DELETE CASCADE,
  topic_id uuid NOT NULL REFERENCES catalog.topics(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (status IN ('NOT_STARTED', 'LEARNING', 'REVIEWING', 'MASTERED')),
  mastery numeric(5,4) NOT NULL DEFAULT 0 CHECK (mastery BETWEEN 0 AND 1),
  sessions integer NOT NULL DEFAULT 0 CHECK (sessions >= 0),
  review_stage smallint NOT NULL DEFAULT 0 CHECK (review_stage BETWEEN 0 AND 4),
  last_studied_at timestamptz,
  next_review_at timestamptz,
  total_minutes numeric(12,2) NOT NULL DEFAULT 0 CHECK (total_minutes >= 0),
  total_questions integer NOT NULL DEFAULT 0 CHECK (total_questions >= 0),
  correct_questions integer NOT NULL DEFAULT 0 CHECK (correct_questions >= 0),
  guessed_questions integer NOT NULL DEFAULT 0 CHECK (guessed_questions >= 0),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, topic_id),
  CONSTRAINT topic_progress_answer_totals CHECK (
    guessed_questions <= correct_questions
    AND correct_questions <= total_questions
  )
);
CREATE INDEX topic_progress_student_review_idx
  ON learning.topic_progress (student_id, next_review_at)
  WHERE next_review_at IS NOT NULL;

CREATE TABLE learning.objective_topics (
  objective_id uuid NOT NULL REFERENCES learning.objectives(id) ON DELETE CASCADE,
  topic_id uuid NOT NULL REFERENCES catalog.topics(id) ON DELETE RESTRICT,
  unit_order integer NOT NULL DEFAULT 0 CHECK (unit_order >= 0),
  topic_order integer NOT NULL DEFAULT 0 CHECK (topic_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (objective_id, topic_id),
  UNIQUE (objective_id, unit_order, topic_order)
);
CREATE INDEX objective_topics_topic_idx
  ON learning.objective_topics (topic_id, objective_id);

CREATE TABLE learning.session_outcomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key uuid NOT NULL,
  student_id uuid NOT NULL REFERENCES identity.student_profiles(user_id) ON DELETE CASCADE,
  student_objective_id uuid REFERENCES learning.student_objectives(id) ON DELETE SET NULL,
  topic_id uuid NOT NULL REFERENCES catalog.topics(id) ON DELETE RESTRICT,
  completed_at timestamptz NOT NULL,
  minutes numeric(8,2) NOT NULL CHECK (minutes >= 0 AND minutes <= 1440),
  correct_answers integer NOT NULL CHECK (correct_answers >= 0),
  total_questions integer NOT NULL CHECK (total_questions >= 0),
  guessed_answers integer NOT NULL DEFAULT 0 CHECK (guessed_answers >= 0),
  confidence smallint NOT NULL CHECK (confidence BETWEEN 1 AND 4),
  resulting_status text NOT NULL
    CHECK (resulting_status IN ('NOT_STARTED', 'LEARNING', 'REVIEWING', 'MASTERED')),
  resulting_mastery numeric(5,4) NOT NULL CHECK (resulting_mastery BETWEEN 0 AND 1),
  resulting_review_stage smallint NOT NULL CHECK (resulting_review_stage BETWEEN 0 AND 4),
  resulting_next_review_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, idempotency_key),
  CONSTRAINT session_outcomes_answer_totals CHECK (
    guessed_answers <= correct_answers
    AND correct_answers <= total_questions
  )
);
CREATE INDEX session_outcomes_student_completed_idx
  ON learning.session_outcomes (student_id, completed_at DESC);
CREATE INDEX session_outcomes_objective_completed_idx
  ON learning.session_outcomes (student_objective_id, completed_at DESC)
  WHERE student_objective_id IS NOT NULL;

ALTER TABLE learning.study_sessions
  ADD COLUMN topic_id uuid REFERENCES catalog.topics(id) ON DELETE RESTRICT,
  ADD COLUMN teaching_method text,
  ADD COLUMN plan_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(plan_snapshot) = 'object'),
  ADD COLUMN state jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(state) = 'object'),
  ADD COLUMN elapsed_seconds integer NOT NULL DEFAULT 0 CHECK (elapsed_seconds >= 0),
  ADD COLUMN correct_answers integer NOT NULL DEFAULT 0 CHECK (correct_answers >= 0),
  ADD COLUMN total_questions integer NOT NULL DEFAULT 0 CHECK (total_questions >= 0),
  ADD COLUMN guessed_answers integer NOT NULL DEFAULT 0 CHECK (guessed_answers >= 0),
  ADD CONSTRAINT study_sessions_answer_totals CHECK (
    guessed_answers <= correct_answers
    AND correct_answers <= total_questions
  );
CREATE INDEX study_sessions_student_topic_idx
  ON learning.study_sessions (student_id, topic_id, last_activity_at DESC)
  WHERE topic_id IS NOT NULL;

CREATE TABLE content.catalog_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES content.sources(id) ON DELETE RESTRICT,
  researcher text NOT NULL CHECK (char_length(trim(researcher)) BETWEEN 1 AND 120),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  status content.source_status NOT NULL DEFAULT 'REVIEW'
    CHECK (status IN ('REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED')),
  submitted_by uuid NOT NULL REFERENCES identity.users(id) ON DELETE RESTRICT,
  reviewed_by uuid REFERENCES identity.users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT catalog_import_review_consistent CHECK (
    (status IN ('APPROVED', 'REJECTED') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
    OR status IN ('REVIEW', 'ARCHIVED')
  )
);
CREATE INDEX catalog_imports_status_created_idx
  ON content.catalog_imports (status, created_at);

CREATE TRIGGER set_topic_progress_updated_at BEFORE UPDATE
ON learning.topic_progress FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();
CREATE TRIGGER set_catalog_imports_updated_at BEFORE UPDATE
ON content.catalog_imports FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();

ALTER TABLE learning.topic_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.topic_progress FORCE ROW LEVEL SECURITY;
ALTER TABLE learning.session_outcomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.session_outcomes FORCE ROW LEVEL SECURITY;
ALTER TABLE content.catalog_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE content.catalog_imports FORCE ROW LEVEL SECURITY;

CREATE POLICY topic_progress_owner ON learning.topic_progress
  USING (student_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (student_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY session_outcomes_owner ON learning.session_outcomes
  USING (student_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (student_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY catalog_imports_reviewer ON content.catalog_imports
  USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'))
  WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));

GRANT SELECT, INSERT, UPDATE, DELETE ON learning.topic_progress TO app_runtime;
GRANT SELECT ON learning.objective_topics TO app_runtime, app_worker, app_readonly;
GRANT SELECT, INSERT, UPDATE, DELETE ON learning.session_outcomes TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON content.catalog_imports TO app_runtime, app_worker;

COMMENT ON TABLE content.catalog_imports IS
  'Staging area for human research. Imports always enter REVIEW and never become production catalog or RAG content automatically.';
