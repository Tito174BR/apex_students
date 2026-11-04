CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS identity;
CREATE SCHEMA IF NOT EXISTS catalog;
CREATE SCHEMA IF NOT EXISTS exam;
CREATE SCHEMA IF NOT EXISTS learning;
CREATE SCHEMA IF NOT EXISTS cognition;
CREATE SCHEMA IF NOT EXISTS content;
CREATE SCHEMA IF NOT EXISTS ai;
CREATE SCHEMA IF NOT EXISTS platform;

CREATE TYPE identity.user_role AS ENUM ('STUDENT', 'EDUCATOR', 'REVIEWER', 'ADMIN', 'SERVICE');
CREATE TYPE identity.user_status AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'DELETED');
CREATE TYPE learning.objective_type AS ENUM ('EXAM', 'FREE_STUDY', 'COURSE');
CREATE TYPE learning.session_status AS ENUM ('ACTIVE', 'PAUSED', 'COMPLETED', 'ABANDONED', 'ARCHIVED');
CREATE TYPE learning.activity_type AS ENUM ('LEARN', 'PRACTICE', 'REVIEW', 'REMEDIATE', 'PREREQUISITE_REVIEW', 'ASSESS', 'ADVANCE');
CREATE TYPE cognition.misconception_status AS ENUM ('SUSPECTED', 'CONFIRMED', 'WEAKENING', 'RESOLVED');
CREATE TYPE cognition.memory_type AS ENUM ('WORKING', 'EPISODIC', 'SEMANTIC', 'PROCEDURAL', 'PROSPECTIVE', 'PEDAGOGICAL', 'DECISION', 'SESSION');
CREATE TYPE content.source_status AS ENUM ('DISCOVERED', 'FETCHED', 'ANALYSIS_PENDING', 'REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED');
CREATE TYPE content.authority_type AS ENUM ('OFFICIAL', 'ACADEMIC', 'INSTITUTIONAL', 'EDITORIAL', 'COMMUNITY', 'UNKNOWN');
CREATE TYPE platform.job_status AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED');

CREATE TABLE platform.audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  schema_name text NOT NULL,
  table_name text NOT NULL,
  operation text NOT NULL CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE')),
  row_id text,
  actor_user_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  old_data jsonb,
  new_data jsonb
);
CREATE INDEX audit_log_actor_occurred_idx ON platform.audit_log (actor_user_id, occurred_at DESC);
CREATE INDEX audit_log_table_occurred_idx ON platform.audit_log (schema_name, table_name, occurred_at DESC);

CREATE OR REPLACE FUNCTION platform.current_user_id() RETURNS uuid
LANGUAGE plpgsql STABLE AS $$
DECLARE value text;
BEGIN
  value := current_setting('app.current_user_id', true);
  IF value IS NULL OR value = '' THEN RETURN NULL; END IF;
  RETURN value::uuid;
EXCEPTION WHEN invalid_text_representation THEN RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION platform.current_role() RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('app.current_role', true), ''), 'ANONYMOUS')
$$;

CREATE OR REPLACE FUNCTION platform.is_privileged() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT platform.current_role() IN ('ADMIN', 'SERVICE')
$$;

CREATE OR REPLACE FUNCTION platform.set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION platform.audit_row() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, platform AS $$
DECLARE old_row jsonb; new_row jsonb; entity_id text;
BEGIN
  old_row := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END;
  new_row := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END;
  entity_id := COALESCE(new_row->>'id', old_row->>'id');
  INSERT INTO platform.audit_log(schema_name, table_name, operation, row_id, actor_user_id, old_data, new_data)
  VALUES (TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP, entity_id, platform.current_user_id(), old_row, new_row);
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE TABLE identity.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  password_hash text,
  role identity.user_role NOT NULL DEFAULT 'STUDENT',
  status identity.user_status NOT NULL DEFAULT 'PENDING',
  email_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT users_email_normalized CHECK (email = lower(trim(email))),
  CONSTRAINT users_password_for_active CHECK (status <> 'ACTIVE' OR password_hash IS NOT NULL)
);
CREATE UNIQUE INDEX users_email_active_uq ON identity.users (email) WHERE deleted_at IS NULL;
CREATE INDEX users_role_status_idx ON identity.users (role, status) WHERE deleted_at IS NULL;

CREATE TABLE identity.student_profiles (
  user_id uuid PRIMARY KEY REFERENCES identity.users(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 120),
  birth_date date,
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  locale text NOT NULL DEFAULT 'pt-BR',
  preferences jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(preferences) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE identity.auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  refresh_token_hash text NOT NULL,
  device_name text,
  ip_address inet,
  user_agent text,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT auth_sessions_expiry CHECK (expires_at > created_at)
);
CREATE UNIQUE INDEX auth_sessions_refresh_hash_uq ON identity.auth_sessions (refresh_token_hash);
CREATE INDEX auth_sessions_user_active_idx ON identity.auth_sessions (user_id, expires_at DESC) WHERE revoked_at IS NULL;

CREATE TABLE catalog.subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subjects_code_format CHECK (code ~ '^[A-Z0-9_]+$')
);

CREATE TABLE catalog.topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES catalog.subjects(id) ON DELETE RESTRICT,
  parent_topic_id uuid REFERENCES catalog.topics(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subject_id, code),
  CONSTRAINT topics_not_self_parent CHECK (id IS DISTINCT FROM parent_topic_id)
);
CREATE INDEX topics_subject_idx ON catalog.topics (subject_id, active);
CREATE INDEX topics_parent_idx ON catalog.topics (parent_topic_id) WHERE parent_topic_id IS NOT NULL;

CREATE TABLE catalog.concepts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES catalog.topics(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL,
  description text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (topic_id, code)
);
CREATE INDEX concepts_topic_idx ON catalog.concepts (topic_id, active);

CREATE TABLE catalog.concept_prerequisites (
  concept_id uuid NOT NULL REFERENCES catalog.concepts(id) ON DELETE CASCADE,
  prerequisite_concept_id uuid NOT NULL REFERENCES catalog.concepts(id) ON DELETE RESTRICT,
  minimum_mastery numeric(4,3) NOT NULL DEFAULT 0.600 CHECK (minimum_mastery BETWEEN 0 AND 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (concept_id, prerequisite_concept_id),
  CONSTRAINT concept_prerequisite_not_self CHECK (concept_id <> prerequisite_concept_id)
);
CREATE INDEX concept_prerequisites_reverse_idx ON catalog.concept_prerequisites (prerequisite_concept_id);

CREATE TABLE content.sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  url text NOT NULL,
  title text NOT NULL,
  authority content.authority_type NOT NULL DEFAULT 'UNKNOWN',
  status content.source_status NOT NULL DEFAULT 'DISCOVERED',
  checksum text,
  discovered_by uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  fetched_at timestamptz,
  analyzed_at timestamptz,
  approved_at timestamptz,
  approved_by uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (url),
  CONSTRAINT source_approval_consistent CHECK (
    (status = 'APPROVED' AND approved_at IS NOT NULL AND approved_by IS NOT NULL)
    OR status <> 'APPROVED'
  )
);
CREATE INDEX sources_status_authority_idx ON content.sources (status, authority);

CREATE TABLE content.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES content.sources(id) ON DELETE CASCADE,
  storage_key text NOT NULL UNIQUE,
  content_type text NOT NULL,
  byte_size bigint NOT NULL CHECK (byte_size >= 0),
  extracted_text text,
  extraction_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX documents_source_idx ON content.documents (source_id);

CREATE TABLE content.chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES content.documents(id) ON DELETE CASCADE,
  ordinal integer NOT NULL CHECK (ordinal >= 0),
  body text NOT NULL CHECK (char_length(body) > 0),
  token_count integer CHECK (token_count >= 0),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, ordinal)
);
CREATE INDEX chunks_document_idx ON content.chunks (document_id, ordinal);
CREATE INDEX chunks_search_idx ON content.chunks USING gin (to_tsvector('portuguese', body));

CREATE TABLE content.claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  statement text NOT NULL,
  normative boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE content.claim_sources (
  claim_id uuid NOT NULL REFERENCES content.claims(id) ON DELETE CASCADE,
  source_id uuid NOT NULL REFERENCES content.sources(id) ON DELETE RESTRICT,
  supports boolean NOT NULL,
  evidence_excerpt text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (claim_id, source_id)
);
CREATE INDEX claim_sources_source_idx ON content.claim_sources (source_id);

CREATE TABLE exam.exams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE exam.blueprints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exam.exams(id) ON DELETE RESTRICT,
  edition integer NOT NULL CHECK (edition BETWEEN 1900 AND 2200),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  official_source_id uuid NOT NULL REFERENCES content.sources(id) ON DELETE RESTRICT,
  valid_from date NOT NULL,
  valid_until date,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_id, edition, version),
  CONSTRAINT blueprint_validity CHECK (valid_until IS NULL OR valid_until >= valid_from)
);
CREATE INDEX blueprints_exam_edition_idx ON exam.blueprints (exam_id, edition DESC, version DESC);

CREATE TABLE exam.blueprint_subjects (
  blueprint_id uuid NOT NULL REFERENCES exam.blueprints(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES catalog.subjects(id) ON DELETE RESTRICT,
  weight numeric(8,4) CHECK (weight IS NULL OR weight >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blueprint_id, subject_id)
);
CREATE INDEX blueprint_subjects_subject_idx ON exam.blueprint_subjects (subject_id);

CREATE TABLE exam.blueprint_topics (
  blueprint_id uuid NOT NULL REFERENCES exam.blueprints(id) ON DELETE CASCADE,
  topic_id uuid NOT NULL REFERENCES catalog.topics(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blueprint_id, topic_id)
);
CREATE INDEX blueprint_topics_topic_idx ON exam.blueprint_topics (topic_id);

CREATE TABLE learning.objectives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type learning.objective_type NOT NULL,
  name text NOT NULL,
  exam_blueprint_id uuid REFERENCES exam.blueprints(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT objective_exam_consistent CHECK (
    (type = 'EXAM' AND exam_blueprint_id IS NOT NULL) OR
    (type <> 'EXAM' AND exam_blueprint_id IS NULL)
  )
);

CREATE TABLE learning.student_objectives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES identity.student_profiles(user_id) ON DELETE CASCADE,
  objective_id uuid NOT NULL REFERENCES learning.objectives(id) ON DELETE RESTRICT,
  target_date date,
  priority smallint NOT NULL DEFAULT 1 CHECK (priority BETWEEN 1 AND 5),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX student_objectives_one_active_uq ON learning.student_objectives (student_id, objective_id) WHERE active;
CREATE INDEX student_objectives_student_idx ON learning.student_objectives (student_id, active, priority DESC);

CREATE TABLE learning.study_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES identity.student_profiles(user_id) ON DELETE CASCADE,
  student_objective_id uuid NOT NULL REFERENCES learning.student_objectives(id) ON DELETE RESTRICT,
  status learning.session_status NOT NULL DEFAULT 'ACTIVE',
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_session_end_consistent CHECK (
    (status IN ('COMPLETED', 'ABANDONED', 'ARCHIVED') AND ended_at IS NOT NULL)
    OR (status IN ('ACTIVE', 'PAUSED') AND ended_at IS NULL)
  )
);
CREATE INDEX study_sessions_student_status_idx ON learning.study_sessions (student_id, status, last_activity_at DESC);
CREATE UNIQUE INDEX study_sessions_one_active_uq ON learning.study_sessions (student_id) WHERE status = 'ACTIVE';

CREATE TABLE learning.session_checkpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES learning.study_sessions(id) ON DELETE CASCADE,
  sequence integer NOT NULL CHECK (sequence > 0),
  state jsonb NOT NULL CHECK (jsonb_typeof(state) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, sequence)
);
CREATE INDEX session_checkpoints_latest_idx ON learning.session_checkpoints (session_id, sequence DESC);

CREATE TABLE learning.activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES learning.study_sessions(id) ON DELETE CASCADE,
  concept_id uuid REFERENCES catalog.concepts(id) ON DELETE RESTRICT,
  type learning.activity_type NOT NULL,
  sequence integer NOT NULL CHECK (sequence > 0),
  policy text NOT NULL,
  reason text NOT NULL,
  confidence numeric(4,3) CHECK (confidence BETWEEN 0 AND 1),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, sequence)
);
CREATE INDEX activities_session_idx ON learning.activities (session_id, sequence);
CREATE INDEX activities_concept_idx ON learning.activities (concept_id, created_at DESC) WHERE concept_id IS NOT NULL;

CREATE TABLE learning.attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id uuid NOT NULL REFERENCES learning.activities(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES identity.student_profiles(user_id) ON DELETE CASCADE,
  answer jsonb NOT NULL,
  correct boolean,
  score numeric(5,4) CHECK (score BETWEEN 0 AND 1),
  latency_ms integer CHECK (latency_ms >= 0),
  hint_count integer NOT NULL DEFAULT 0 CHECK (hint_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX attempts_student_created_idx ON learning.attempts (student_id, created_at DESC);
CREATE INDEX attempts_activity_idx ON learning.attempts (activity_id, created_at);

CREATE TABLE cognition.student_concept_state (
  student_id uuid NOT NULL REFERENCES identity.student_profiles(user_id) ON DELETE CASCADE,
  concept_id uuid NOT NULL REFERENCES catalog.concepts(id) ON DELETE CASCADE,
  mastery numeric(4,3) NOT NULL DEFAULT 0 CHECK (mastery BETWEEN 0 AND 1),
  retention numeric(4,3) NOT NULL DEFAULT 0 CHECK (retention BETWEEN 0 AND 1),
  confidence numeric(4,3) NOT NULL DEFAULT 0 CHECK (confidence BETWEEN 0 AND 1),
  evidence_count integer NOT NULL DEFAULT 0 CHECK (evidence_count >= 0),
  last_evidence_at timestamptz,
  next_review_at timestamptz,
  model_version text NOT NULL DEFAULT 'DETERMINISTIC_V1',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, concept_id)
);
CREATE INDEX student_concept_review_idx ON cognition.student_concept_state (student_id, next_review_at) WHERE next_review_at IS NOT NULL;
CREATE INDEX concept_state_weak_idx ON cognition.student_concept_state (student_id, mastery, retention);

CREATE TABLE cognition.misconceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES identity.student_profiles(user_id) ON DELETE CASCADE,
  concept_id uuid NOT NULL REFERENCES catalog.concepts(id) ON DELETE CASCADE,
  description text NOT NULL,
  status cognition.misconception_status NOT NULL DEFAULT 'SUSPECTED',
  evidence_count integer NOT NULL DEFAULT 1 CHECK (evidence_count > 0),
  confidence numeric(4,3) NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT misconception_resolution CHECK ((status = 'RESOLVED') = (resolved_at IS NOT NULL))
);
CREATE INDEX misconceptions_student_status_idx ON cognition.misconceptions (student_id, status, updated_at DESC);
CREATE INDEX misconceptions_concept_idx ON cognition.misconceptions (concept_id, status);

CREATE TABLE cognition.memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES identity.student_profiles(user_id) ON DELETE CASCADE,
  session_id uuid REFERENCES learning.study_sessions(id) ON DELETE SET NULL,
  type cognition.memory_type NOT NULL,
  summary text NOT NULL,
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(evidence) = 'array'),
  confidence numeric(4,3) NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  strength numeric(4,3) NOT NULL DEFAULT 1 CHECK (strength BETWEEN 0 AND 1),
  expires_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX memories_student_type_idx ON cognition.memories (student_id, type, updated_at DESC) WHERE archived_at IS NULL;
CREATE INDEX memories_expiry_idx ON cognition.memories (expires_at) WHERE expires_at IS NOT NULL AND archived_at IS NULL;

CREATE TABLE cognition.decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid REFERENCES identity.student_profiles(user_id) ON DELETE CASCADE,
  session_id uuid REFERENCES learning.study_sessions(id) ON DELETE CASCADE,
  decision_type text NOT NULL,
  decision jsonb NOT NULL,
  reason text NOT NULL,
  policy text NOT NULL,
  confidence numeric(4,3) CHECK (confidence BETWEEN 0 AND 1),
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(evidence) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX decisions_student_created_idx ON cognition.decisions (student_id, created_at DESC) WHERE student_id IS NOT NULL;
CREATE INDEX decisions_session_idx ON cognition.decisions (session_id, created_at) WHERE session_id IS NOT NULL;

CREATE TABLE ai.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES identity.student_profiles(user_id) ON DELETE CASCADE,
  session_id uuid REFERENCES learning.study_sessions(id) ON DELETE SET NULL,
  title text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX conversations_student_idx ON ai.conversations (student_id, updated_at DESC);

CREATE TABLE ai.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES ai.conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('SYSTEM', 'USER', 'ASSISTANT', 'TOOL')),
  content text NOT NULL,
  model text,
  prompt_tokens integer CHECK (prompt_tokens >= 0),
  completion_tokens integer CHECK (completion_tokens >= 0),
  finish_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_conversation_idx ON ai.messages (conversation_id, created_at);

CREATE TABLE ai.usage_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  student_id uuid REFERENCES identity.student_profiles(user_id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES ai.conversations(id) ON DELETE SET NULL,
  provider text NOT NULL,
  model text NOT NULL,
  operation text NOT NULL,
  prompt_tokens integer NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
  completion_tokens integer NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
  latency_ms integer CHECK (latency_ms >= 0),
  success boolean NOT NULL,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX usage_events_student_created_idx ON ai.usage_events (student_id, created_at DESC) WHERE student_id IS NOT NULL;
CREATE INDEX usage_events_provider_created_idx ON ai.usage_events (provider, model, created_at DESC);

CREATE TABLE platform.outbox_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type text NOT NULL,
  aggregate_type text NOT NULL,
  aggregate_id text NOT NULL,
  payload jsonb NOT NULL,
  status platform.job_status NOT NULL DEFAULT 'PENDING',
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  available_at timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz,
  locked_by text,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX outbox_jobs_worker_idx ON platform.outbox_jobs (status, available_at, created_at) WHERE status IN ('PENDING', 'FAILED');
CREATE INDEX outbox_jobs_aggregate_idx ON platform.outbox_jobs (aggregate_type, aggregate_id, created_at);

DO $$
DECLARE target regclass;
BEGIN
  FOREACH target IN ARRAY ARRAY[
    'identity.users'::regclass, 'identity.student_profiles'::regclass,
    'catalog.subjects'::regclass, 'catalog.topics'::regclass, 'catalog.concepts'::regclass,
    'content.sources'::regclass, 'content.documents'::regclass, 'content.claims'::regclass,
    'exam.exams'::regclass, 'exam.blueprints'::regclass,
    'learning.objectives'::regclass, 'learning.student_objectives'::regclass,
    'learning.study_sessions'::regclass, 'cognition.misconceptions'::regclass,
    'cognition.memories'::regclass, 'ai.conversations'::regclass,
    'platform.outbox_jobs'::regclass
  ] LOOP
    EXECUTE format('CREATE TRIGGER set_updated_at BEFORE UPDATE ON %s FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at()', target);
  END LOOP;
END $$;

CREATE TRIGGER audit_users AFTER INSERT OR UPDATE OR DELETE ON identity.users FOR EACH ROW EXECUTE FUNCTION platform.audit_row();
CREATE TRIGGER audit_sources AFTER INSERT OR UPDATE OR DELETE ON content.sources FOR EACH ROW EXECUTE FUNCTION platform.audit_row();
CREATE TRIGGER audit_blueprints AFTER INSERT OR UPDATE OR DELETE ON exam.blueprints FOR EACH ROW EXECUTE FUNCTION platform.audit_row();
CREATE TRIGGER audit_study_sessions AFTER INSERT OR UPDATE OR DELETE ON learning.study_sessions FOR EACH ROW EXECUTE FUNCTION platform.audit_row();
CREATE TRIGGER audit_concept_state AFTER INSERT OR UPDATE OR DELETE ON cognition.student_concept_state FOR EACH ROW EXECUTE FUNCTION platform.audit_row();

ALTER TABLE identity.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.student_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.auth_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.student_objectives ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.study_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.session_checkpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE cognition.student_concept_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE cognition.misconceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE cognition.memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE cognition.decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai.usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE content.sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE content.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE content.chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE content.claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE content.claim_sources ENABLE ROW LEVEL SECURITY;

CREATE POLICY users_owner_read ON identity.users FOR SELECT USING (id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY users_owner_update ON identity.users FOR UPDATE USING (id = platform.current_user_id() OR platform.is_privileged()) WITH CHECK (id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY student_profiles_owner ON identity.student_profiles USING (user_id = platform.current_user_id() OR platform.is_privileged()) WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY auth_sessions_owner ON identity.auth_sessions USING (user_id = platform.current_user_id() OR platform.is_privileged()) WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY student_objectives_owner ON learning.student_objectives USING (student_id = platform.current_user_id() OR platform.is_privileged()) WITH CHECK (student_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY study_sessions_owner ON learning.study_sessions USING (student_id = platform.current_user_id() OR platform.is_privileged()) WITH CHECK (student_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY checkpoints_owner ON learning.session_checkpoints USING (EXISTS (SELECT 1 FROM learning.study_sessions s WHERE s.id = session_id AND (s.student_id = platform.current_user_id() OR platform.is_privileged()))) WITH CHECK (EXISTS (SELECT 1 FROM learning.study_sessions s WHERE s.id = session_id AND (s.student_id = platform.current_user_id() OR platform.is_privileged())));
CREATE POLICY activities_owner ON learning.activities USING (EXISTS (SELECT 1 FROM learning.study_sessions s WHERE s.id = session_id AND (s.student_id = platform.current_user_id() OR platform.is_privileged()))) WITH CHECK (EXISTS (SELECT 1 FROM learning.study_sessions s WHERE s.id = session_id AND (s.student_id = platform.current_user_id() OR platform.is_privileged())));
CREATE POLICY attempts_owner ON learning.attempts USING (student_id = platform.current_user_id() OR platform.is_privileged()) WITH CHECK (student_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY concept_state_owner ON cognition.student_concept_state USING (student_id = platform.current_user_id() OR platform.is_privileged()) WITH CHECK (student_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY misconceptions_owner ON cognition.misconceptions USING (student_id = platform.current_user_id() OR platform.is_privileged()) WITH CHECK (student_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY memories_owner ON cognition.memories USING (student_id = platform.current_user_id() OR platform.is_privileged()) WITH CHECK (student_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY decisions_owner ON cognition.decisions USING (student_id = platform.current_user_id() OR platform.is_privileged()) WITH CHECK (student_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY conversations_owner ON ai.conversations USING (student_id = platform.current_user_id() OR platform.is_privileged()) WITH CHECK (student_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY messages_owner ON ai.messages USING (EXISTS (SELECT 1 FROM ai.conversations c WHERE c.id = conversation_id AND (c.student_id = platform.current_user_id() OR platform.is_privileged()))) WITH CHECK (EXISTS (SELECT 1 FROM ai.conversations c WHERE c.id = conversation_id AND (c.student_id = platform.current_user_id() OR platform.is_privileged())));
CREATE POLICY usage_events_owner_read ON ai.usage_events FOR SELECT USING (student_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY usage_events_service_write ON ai.usage_events FOR INSERT WITH CHECK (platform.is_privileged());
CREATE POLICY content_reviewer_access ON content.sources USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE')) WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));
CREATE POLICY documents_reviewer_access ON content.documents USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE')) WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));
CREATE POLICY chunks_approved_read ON content.chunks FOR SELECT USING (EXISTS (SELECT 1 FROM content.documents d JOIN content.sources s ON s.id = d.source_id WHERE d.id = document_id AND s.status = 'APPROVED') OR platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));
CREATE POLICY chunks_reviewer_write ON content.chunks FOR ALL USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE')) WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));
CREATE POLICY claims_read ON content.claims FOR SELECT USING (true);
CREATE POLICY claims_reviewer_write ON content.claims FOR ALL USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE')) WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));
CREATE POLICY claim_sources_read ON content.claim_sources FOR SELECT USING (true);
CREATE POLICY claim_sources_reviewer_write ON content.claim_sources FOR ALL USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE')) WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));

COMMENT ON FUNCTION platform.current_user_id IS 'Application must SET LOCAL app.current_user_id inside each transaction before accessing RLS-protected data.';
COMMENT ON FUNCTION platform.current_role IS 'Application must SET LOCAL app.current_role inside each transaction. Never trust a client-provided value.';
COMMENT ON TABLE cognition.memories IS 'Stores structured summaries/evidence only; raw chain-of-thought is prohibited.';
