-- APEX AI v3: tenant boundary and Agent Core persistence.
-- Existing rows deliberately remain without organization_id and are therefore
-- quarantined until an administrator performs an explicit ownership mapping.

CREATE SCHEMA IF NOT EXISTS agent;

CREATE TYPE identity.organization_role AS ENUM ('OWNER', 'ADMIN', 'MEMBER', 'VIEWER');
CREATE TYPE identity.membership_status AS ENUM ('ACTIVE', 'SUSPENDED', 'LEFT');
CREATE TYPE agent.visibility AS ENUM ('PRIVATE', 'ORGANIZATION');
CREATE TYPE agent.index_status AS ENUM ('PENDING', 'INDEXING', 'READY', 'FAILED', 'DELETED');
CREATE TYPE agent.tool_status AS ENUM ('PENDING_CONFIRMATION', 'RUNNING', 'SUCCEEDED', 'FAILED', 'DENIED', 'TIMED_OUT');

CREATE OR REPLACE FUNCTION platform.current_organization_id() RETURNS uuid
LANGUAGE plpgsql STABLE AS $$
DECLARE value text;
BEGIN
  value := current_setting('app.current_organization_id', true);
  IF value IS NULL OR value = '' THEN RETURN NULL; END IF;
  RETURN value::uuid;
EXCEPTION WHEN invalid_text_representation THEN RETURN NULL;
END $$;

CREATE TABLE identity.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  created_by uuid NOT NULL REFERENCES identity.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX organizations_slug_active_uq ON identity.organizations(slug) WHERE deleted_at IS NULL;

CREATE TABLE identity.organization_members (
  organization_id uuid NOT NULL REFERENCES identity.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  role identity.organization_role NOT NULL DEFAULT 'MEMBER',
  status identity.membership_status NOT NULL DEFAULT 'ACTIVE',
  joined_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, user_id)
);
CREATE INDEX organization_members_user_active_idx ON identity.organization_members(user_id, organization_id) WHERE status = 'ACTIVE';

CREATE OR REPLACE FUNCTION platform.is_current_org_member() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, identity, platform AS $$
  SELECT EXISTS (
    SELECT 1 FROM identity.organization_members m
     WHERE m.organization_id = platform.current_organization_id()
       AND m.user_id = platform.current_user_id() AND m.status = 'ACTIVE'
  )
$$;

CREATE OR REPLACE FUNCTION platform.current_org_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, identity, platform AS $$
  SELECT COALESCE((
    SELECT m.role::text FROM identity.organization_members m
     WHERE m.organization_id = platform.current_organization_id()
       AND m.user_id = platform.current_user_id() AND m.status = 'ACTIVE'
  ), 'NONE')
$$;

ALTER TABLE ai.conversations ADD COLUMN organization_id uuid REFERENCES identity.organizations(id) ON DELETE RESTRICT;
CREATE INDEX conversations_org_student_updated_idx ON ai.conversations(organization_id, student_id, updated_at DESC) WHERE organization_id IS NOT NULL;

DROP POLICY conversations_owner ON ai.conversations;
CREATE POLICY conversations_tenant_owner ON ai.conversations
  USING (organization_id = platform.current_organization_id() AND student_id = platform.current_user_id() AND platform.is_current_org_member())
  WITH CHECK (organization_id = platform.current_organization_id() AND student_id = platform.current_user_id() AND platform.is_current_org_member());
DROP POLICY messages_owner ON ai.messages;
CREATE POLICY messages_tenant_owner ON ai.messages
  USING (EXISTS (SELECT 1 FROM ai.conversations c WHERE c.id = conversation_id AND c.organization_id = platform.current_organization_id() AND c.student_id = platform.current_user_id() AND platform.is_current_org_member()))
  WITH CHECK (EXISTS (SELECT 1 FROM ai.conversations c WHERE c.id = conversation_id AND c.organization_id = platform.current_organization_id() AND c.student_id = platform.current_user_id() AND platform.is_current_org_member()));

CREATE TABLE agent.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES identity.organizations(id) ON DELETE RESTRICT,
  owner_user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE RESTRICT,
  filename text NOT NULL CHECK (char_length(trim(filename)) BETWEEN 1 AND 255),
  content_type text NOT NULL,
  visibility agent.visibility NOT NULL DEFAULT 'PRIVATE',
  content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  storage_key text NOT NULL UNIQUE,
  rag_document_id text,
  index_status agent.index_status NOT NULL DEFAULT 'PENDING',
  index_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (organization_id, content_hash)
);
CREATE INDEX agent_documents_org_status_idx ON agent.documents(organization_id, index_status, updated_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX agent_documents_owner_idx ON agent.documents(organization_id, owner_user_id, created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE agent.memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES identity.organizations(id) ON DELETE RESTRICT,
  owner_user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  visibility agent.visibility NOT NULL DEFAULT 'PRIVATE',
  content text NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 8000),
  origin text NOT NULL CHECK (origin IN ('USER_EXPLICIT', 'AUTHORIZED_AUTOMATION', 'IMPORT')),
  source_conversation_id uuid REFERENCES ai.conversations(id) ON DELETE SET NULL,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX agent_memories_scope_idx ON agent.memories(organization_id, owner_user_id, visibility, updated_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE agent.tool_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES identity.organizations(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE RESTRICT,
  conversation_id uuid REFERENCES ai.conversations(id) ON DELETE SET NULL,
  tool_name text NOT NULL,
  arguments jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(arguments) = 'object'),
  result_summary jsonb,
  status agent.tool_status NOT NULL,
  duration_ms integer CHECK (duration_ms IS NULL OR duration_ms >= 0),
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX tool_executions_tenant_conversation_idx ON agent.tool_executions(organization_id, conversation_id, created_at DESC);

CREATE TABLE agent.security_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid REFERENCES identity.organizations(id) ON DELETE SET NULL,
  user_id uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  resource_type text,
  resource_id text,
  outcome text NOT NULL CHECK (outcome IN ('ALLOWED', 'DENIED', 'FAILED')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX security_audit_tenant_time_idx ON agent.security_audit(organization_id, occurred_at DESC);

CREATE TRIGGER set_organizations_updated_at BEFORE UPDATE ON identity.organizations FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();
CREATE TRIGGER set_organization_members_updated_at BEFORE UPDATE ON identity.organization_members FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();
CREATE TRIGGER set_agent_documents_updated_at BEFORE UPDATE ON agent.documents FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();
CREATE TRIGGER set_agent_memories_updated_at BEFORE UPDATE ON agent.memories FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();

ALTER TABLE identity.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.organizations FORCE ROW LEVEL SECURITY;
ALTER TABLE identity.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.organization_members FORCE ROW LEVEL SECURITY;
ALTER TABLE agent.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent.documents FORCE ROW LEVEL SECURITY;
ALTER TABLE agent.memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent.memories FORCE ROW LEVEL SECURITY;
ALTER TABLE agent.tool_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent.tool_executions FORCE ROW LEVEL SECURITY;
ALTER TABLE agent.security_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent.security_audit FORCE ROW LEVEL SECURITY;

CREATE POLICY organizations_member_read ON identity.organizations FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM identity.organization_members m WHERE m.organization_id = id AND m.user_id = platform.current_user_id() AND m.status = 'ACTIVE')
    OR (created_by = platform.current_user_id() AND NOT EXISTS (SELECT 1 FROM identity.organization_members m WHERE m.organization_id = id))
  );
CREATE POLICY organizations_authenticated_create ON identity.organizations FOR INSERT
  WITH CHECK (created_by = platform.current_user_id());
CREATE POLICY organizations_owner_update ON identity.organizations FOR UPDATE
  USING (platform.current_organization_id() = id AND platform.current_org_role() = 'OWNER')
  WITH CHECK (platform.current_organization_id() = id AND platform.current_org_role() = 'OWNER');
CREATE POLICY organization_members_same_org_read ON identity.organization_members FOR SELECT
  USING (user_id = platform.current_user_id() OR (organization_id = platform.current_organization_id() AND platform.current_org_role() IN ('OWNER','ADMIN')));
CREATE POLICY organization_members_admin_write ON identity.organization_members FOR ALL
  USING (organization_id = platform.current_organization_id() AND platform.current_org_role() IN ('OWNER','ADMIN'))
  WITH CHECK (organization_id = platform.current_organization_id() AND platform.current_org_role() IN ('OWNER','ADMIN'));
CREATE POLICY organization_members_owner_bootstrap ON identity.organization_members FOR INSERT
  WITH CHECK (user_id = platform.current_user_id() AND role = 'OWNER' AND EXISTS (
    SELECT 1 FROM identity.organizations o WHERE o.id = organization_id AND o.created_by = platform.current_user_id()
  ));

CREATE POLICY documents_authorized ON agent.documents
  USING (organization_id = platform.current_organization_id() AND platform.is_current_org_member() AND (visibility = 'ORGANIZATION' OR owner_user_id = platform.current_user_id()))
  WITH CHECK (organization_id = platform.current_organization_id() AND platform.is_current_org_member() AND owner_user_id = platform.current_user_id() AND platform.current_org_role() <> 'VIEWER');
CREATE POLICY memories_authorized ON agent.memories
  USING (organization_id = platform.current_organization_id() AND platform.is_current_org_member() AND (visibility = 'ORGANIZATION' OR owner_user_id = platform.current_user_id()))
  WITH CHECK (organization_id = platform.current_organization_id() AND platform.is_current_org_member() AND owner_user_id = platform.current_user_id() AND platform.current_org_role() <> 'VIEWER');
CREATE POLICY tool_executions_owner ON agent.tool_executions
  USING (organization_id = platform.current_organization_id() AND user_id = platform.current_user_id() AND platform.is_current_org_member())
  WITH CHECK (organization_id = platform.current_organization_id() AND user_id = platform.current_user_id() AND platform.is_current_org_member());
CREATE POLICY security_audit_tenant_read ON agent.security_audit FOR SELECT
  USING (organization_id = platform.current_organization_id() AND platform.current_org_role() IN ('OWNER','ADMIN'));
CREATE POLICY security_audit_insert ON agent.security_audit FOR INSERT
  WITH CHECK (organization_id = platform.current_organization_id() AND user_id = platform.current_user_id() AND platform.is_current_org_member());

GRANT USAGE ON SCHEMA agent TO app_runtime, app_worker, app_readonly;
GRANT SELECT, INSERT, UPDATE, DELETE ON identity.organizations, identity.organization_members TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON agent.documents, agent.memories, agent.tool_executions TO app_runtime;
GRANT SELECT, INSERT ON agent.security_audit TO app_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA agent TO app_runtime;

COMMENT ON COLUMN ai.conversations.organization_id IS 'NULL means quarantined legacy conversation; never visible through tenant APIs.';
COMMENT ON TABLE agent.documents IS 'PostgreSQL authorization catalog; SQLite vector identifiers must include organization_id and document id.';
