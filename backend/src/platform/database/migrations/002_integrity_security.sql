DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    CREATE ROLE app_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_worker') THEN
    CREATE ROLE app_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_readonly') THEN
    CREATE ROLE app_readonly NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA identity, catalog, exam, learning, cognition, content, ai, platform FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA identity, catalog, exam, learning, cognition, content, ai, platform FROM PUBLIC;

GRANT USAGE ON SCHEMA identity, catalog, exam, learning, cognition, content, ai, platform TO app_runtime, app_worker, app_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA catalog, exam TO app_runtime, app_worker, app_readonly;
GRANT SELECT ON learning.objectives TO app_runtime, app_worker, app_readonly;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA identity, learning, cognition, ai TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA content TO app_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON platform.outbox_jobs TO app_worker;
GRANT SELECT ON platform.audit_log TO app_readonly;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA identity, learning, cognition, content, ai, platform TO app_runtime, app_worker;

ALTER TABLE identity.users FORCE ROW LEVEL SECURITY;
ALTER TABLE identity.student_profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE identity.auth_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE learning.student_objectives FORCE ROW LEVEL SECURITY;
ALTER TABLE learning.study_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE learning.session_checkpoints FORCE ROW LEVEL SECURITY;
ALTER TABLE learning.activities FORCE ROW LEVEL SECURITY;
ALTER TABLE learning.attempts FORCE ROW LEVEL SECURITY;
ALTER TABLE cognition.student_concept_state FORCE ROW LEVEL SECURITY;
ALTER TABLE cognition.misconceptions FORCE ROW LEVEL SECURITY;
ALTER TABLE cognition.memories FORCE ROW LEVEL SECURITY;
ALTER TABLE cognition.decisions FORCE ROW LEVEL SECURITY;
ALTER TABLE ai.conversations FORCE ROW LEVEL SECURITY;
ALTER TABLE ai.messages FORCE ROW LEVEL SECURITY;
ALTER TABLE ai.usage_events FORCE ROW LEVEL SECURITY;
ALTER TABLE content.sources FORCE ROW LEVEL SECURITY;
ALTER TABLE content.documents FORCE ROW LEVEL SECURITY;
ALTER TABLE content.chunks FORCE ROW LEVEL SECURITY;
ALTER TABLE content.claims FORCE ROW LEVEL SECURITY;
ALTER TABLE content.claim_sources FORCE ROW LEVEL SECURITY;

CREATE POLICY users_service_all ON identity.users FOR ALL
USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());

ALTER TABLE learning.student_objectives ADD CONSTRAINT student_objectives_id_student_uq UNIQUE (id, student_id);
ALTER TABLE learning.study_sessions
  DROP CONSTRAINT study_sessions_student_objective_id_fkey,
  ADD CONSTRAINT study_sessions_objective_owner_fk
    FOREIGN KEY (student_objective_id, student_id)
    REFERENCES learning.student_objectives(id, student_id) ON DELETE RESTRICT;

CREATE OR REPLACE FUNCTION catalog.validate_topic_parent() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE parent_subject uuid;
BEGIN
  IF NEW.parent_topic_id IS NULL THEN RETURN NEW; END IF;
  SELECT subject_id INTO parent_subject FROM catalog.topics WHERE id = NEW.parent_topic_id;
  IF parent_subject IS DISTINCT FROM NEW.subject_id THEN
    RAISE EXCEPTION 'parent topic must belong to the same subject' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_topic_parent BEFORE INSERT OR UPDATE OF parent_topic_id, subject_id
ON catalog.topics FOR EACH ROW EXECUTE FUNCTION catalog.validate_topic_parent();

CREATE OR REPLACE FUNCTION catalog.prevent_prerequisite_cycle() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    WITH RECURSIVE dependencies(id) AS (
      SELECT NEW.prerequisite_concept_id
      UNION
      SELECT cp.prerequisite_concept_id
      FROM catalog.concept_prerequisites cp
      JOIN dependencies d ON cp.concept_id = d.id
      WHERE (cp.concept_id, cp.prerequisite_concept_id) IS DISTINCT FROM (NEW.concept_id, NEW.prerequisite_concept_id)
    )
    SELECT 1 FROM dependencies WHERE id = NEW.concept_id
  ) THEN
    RAISE EXCEPTION 'concept prerequisite cycle detected' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER prevent_prerequisite_cycle BEFORE INSERT OR UPDATE
ON catalog.concept_prerequisites FOR EACH ROW EXECUTE FUNCTION catalog.prevent_prerequisite_cycle();

CREATE OR REPLACE FUNCTION exam.validate_blueprint_topic_subject() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM catalog.topics t
    JOIN exam.blueprint_subjects bs ON bs.subject_id = t.subject_id
    WHERE t.id = NEW.topic_id AND bs.blueprint_id = NEW.blueprint_id
  ) THEN
    RAISE EXCEPTION 'topic subject is not enabled by this blueprint' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_blueprint_topic_subject BEFORE INSERT OR UPDATE
ON exam.blueprint_topics FOR EACH ROW EXECUTE FUNCTION exam.validate_blueprint_topic_subject();

CREATE OR REPLACE FUNCTION learning.validate_attempt_student() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM learning.activities a
    JOIN learning.study_sessions s ON s.id = a.session_id
    WHERE a.id = NEW.activity_id AND s.student_id = NEW.student_id
  ) THEN
    RAISE EXCEPTION 'attempt student must own the activity session' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_attempt_student BEFORE INSERT OR UPDATE OF activity_id, student_id
ON learning.attempts FOR EACH ROW EXECUTE FUNCTION learning.validate_attempt_student();

CREATE OR REPLACE FUNCTION content.validate_source_approval() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'APPROVED' AND (
    NEW.analyzed_at IS NULL OR NOT EXISTS (
      SELECT 1 FROM content.documents d
      JOIN content.chunks c ON c.document_id = d.id
      WHERE d.source_id = NEW.id AND char_length(c.body) > 0
    )
  ) THEN
    RAISE EXCEPTION 'approved source requires completed analysis and at least one valid chunk' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_source_approval BEFORE INSERT OR UPDATE OF status, analyzed_at
ON content.sources FOR EACH ROW EXECUTE FUNCTION content.validate_source_approval();

COMMENT ON ROLE app_runtime IS 'Grant to the API login role; RLS context must be set with SET LOCAL per transaction.';
COMMENT ON ROLE app_worker IS 'Grant to the worker login role; use app.current_role=SERVICE for controlled background operations.';
COMMENT ON ROLE app_readonly IS 'Operational read-only role; RLS and explicit grants still apply.';
