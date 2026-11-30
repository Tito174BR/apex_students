-- Published onboarding catalog. Rows are materialized only from an approved
-- human-research import; draft payloads remain isolated in content.catalog_imports.

CREATE TABLE catalog.programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9_]+$'),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 200),
  goal text NOT NULL CHECK (
    goal IN ('enem', 'vestibular', 'concurso', 'faculdade-pos', 'tecnico', 'reforco', 'livre')
  ),
  level text CHECK (level IS NULL OR level IN ('tecnico', 'superior')),
  group_name text,
  area text CHECK (area IS NULL OR area IN ('exatas', 'biologicas', 'humanas', 'tecnico')),
  source_id uuid NOT NULL REFERENCES content.sources(id) ON DELETE RESTRICT,
  catalog_import_id uuid NOT NULL UNIQUE REFERENCES content.catalog_imports(id) ON DELETE RESTRICT,
  active boolean NOT NULL DEFAULT true,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX programs_one_default_per_goal_uq
  ON catalog.programs (goal) WHERE active AND is_default;
CREATE INDEX programs_goal_active_idx
  ON catalog.programs (goal, active, name);

CREATE TABLE catalog.program_subjects (
  program_id uuid NOT NULL REFERENCES catalog.programs(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES catalog.subjects(id) ON DELETE RESTRICT,
  subject_order integer NOT NULL CHECK (subject_order >= 0),
  PRIMARY KEY (program_id, subject_id),
  UNIQUE (program_id, subject_order)
);

CREATE TABLE catalog.program_topics (
  program_id uuid NOT NULL REFERENCES catalog.programs(id) ON DELETE CASCADE,
  topic_id uuid NOT NULL REFERENCES catalog.topics(id) ON DELETE RESTRICT,
  topic_order integer NOT NULL CHECK (topic_order >= 0),
  PRIMARY KEY (program_id, topic_id),
  UNIQUE (program_id, topic_order)
);

CREATE TRIGGER set_programs_updated_at BEFORE UPDATE
ON catalog.programs FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();

ALTER TABLE catalog.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.subjects FORCE ROW LEVEL SECURITY;
ALTER TABLE catalog.topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.topics FORCE ROW LEVEL SECURITY;
ALTER TABLE catalog.concepts ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.concepts FORCE ROW LEVEL SECURITY;
ALTER TABLE catalog.programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.programs FORCE ROW LEVEL SECURITY;
ALTER TABLE catalog.program_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.program_subjects FORCE ROW LEVEL SECURITY;
ALTER TABLE catalog.program_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.program_topics FORCE ROW LEVEL SECURITY;

CREATE POLICY subjects_public_read ON catalog.subjects FOR SELECT USING (true);
CREATE POLICY topics_public_read ON catalog.topics FOR SELECT USING (true);
CREATE POLICY concepts_public_read ON catalog.concepts FOR SELECT USING (true);
CREATE POLICY programs_public_read ON catalog.programs FOR SELECT USING (true);
CREATE POLICY program_subjects_public_read ON catalog.program_subjects FOR SELECT USING (true);
CREATE POLICY program_topics_public_read ON catalog.program_topics FOR SELECT USING (true);

CREATE POLICY subjects_reviewer_write ON catalog.subjects FOR ALL
  USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'))
  WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));
CREATE POLICY topics_reviewer_write ON catalog.topics FOR ALL
  USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'))
  WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));
CREATE POLICY concepts_reviewer_write ON catalog.concepts FOR ALL
  USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'))
  WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));
CREATE POLICY programs_reviewer_write ON catalog.programs FOR ALL
  USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'))
  WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));
CREATE POLICY program_subjects_reviewer_write ON catalog.program_subjects FOR ALL
  USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'))
  WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));
CREATE POLICY program_topics_reviewer_write ON catalog.program_topics FOR ALL
  USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'))
  WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));

GRANT SELECT, INSERT, UPDATE, DELETE ON
  catalog.subjects, catalog.topics, catalog.concepts,
  catalog.programs, catalog.program_subjects, catalog.program_topics
TO app_runtime;
GRANT SELECT ON
  catalog.programs, catalog.program_subjects, catalog.program_topics
TO app_worker, app_readonly;

COMMENT ON TABLE catalog.programs IS
  'Production onboarding programs materialized transactionally from APPROVED human-research imports.';
