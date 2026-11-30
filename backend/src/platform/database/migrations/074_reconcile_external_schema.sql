-- Reconcilia objetos que chegaram ao banco compartilhado por migrations de outro
-- checkout, mas nunca foram versionados neste repositório. Os nomes antigos já
-- constam no ledger de produção e não podem ser recriados com checksums inventados.
-- Esta migration é idempotente: no banco atual ela só confirma o estado; em uma
-- instalação nova ela cria o mesmo contrato antes de a aplicação usá-lo.

ALTER TABLE identity.auth_sessions
  ADD COLUMN IF NOT EXISTS previous_refresh_token_hash text,
  ADD COLUMN IF NOT EXISTS rotated_at timestamptz;

CREATE INDEX IF NOT EXISTS auth_sessions_previous_refresh_hash_idx
  ON identity.auth_sessions (previous_refresh_token_hash)
  WHERE previous_refresh_token_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS platform.sent_emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  to_address text NOT NULL
    CHECK (char_length(to_address) BETWEEN 3 AND 1000),
  cc_address text
    CHECK (cc_address IS NULL OR char_length(cc_address) <= 1000),
  subject text NOT NULL
    CHECK (char_length(subject) BETWEEN 1 AND 200),
  text_body text NOT NULL,
  html_body text,
  message_id text,
  sent_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sent_emails_sent_idx
  ON platform.sent_emails (sent_at DESC);

GRANT SELECT ON platform.sent_emails TO app_runtime;
ALTER TABLE platform.sent_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.sent_emails FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'platform' AND tablename = 'sent_emails'
       AND policyname = 'sent_emails_privileged_read'
  ) THEN
    CREATE POLICY sent_emails_privileged_read ON platform.sent_emails
      FOR SELECT USING (platform.is_privileged());
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'platform' AND tablename = 'sent_emails'
       AND policyname = 'sent_emails_service_insert'
  ) THEN
    CREATE POLICY sent_emails_service_insert ON platform.sent_emails
      FOR INSERT WITH CHECK (platform.current_role() = 'SERVICE');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS identity.closed_beta_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL
    CHECK (email = lower(email) AND char_length(email) BETWEEN 3 AND 254),
  invited_by uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  invited_at timestamptz NOT NULL DEFAULT now(),
  welcome_seen_at timestamptz,
  ended_at timestamptz,
  ended_by uuid REFERENCES identity.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS closed_beta_invites_open_email_idx
  ON identity.closed_beta_invites (email) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS closed_beta_invites_invited_idx
  ON identity.closed_beta_invites (invited_at DESC);

GRANT SELECT, INSERT, UPDATE ON identity.closed_beta_invites TO app_runtime;
ALTER TABLE identity.closed_beta_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.closed_beta_invites FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'identity' AND tablename = 'closed_beta_invites'
       AND policyname = 'closed_beta_invites_privileged_insert'
  ) THEN
    CREATE POLICY closed_beta_invites_privileged_insert
      ON identity.closed_beta_invites FOR INSERT
      WITH CHECK (platform.is_privileged());
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'identity' AND tablename = 'closed_beta_invites'
       AND policyname = 'closed_beta_invites_read'
  ) THEN
    CREATE POLICY closed_beta_invites_read
      ON identity.closed_beta_invites FOR SELECT
      USING (
        platform.is_privileged()
        OR email = (
          SELECT lower(users.email) FROM identity.users
           WHERE users.id = platform.current_user_id()
        )
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'identity' AND tablename = 'closed_beta_invites'
       AND policyname = 'closed_beta_invites_update'
  ) THEN
    CREATE POLICY closed_beta_invites_update
      ON identity.closed_beta_invites FOR UPDATE
      USING (
        platform.is_privileged()
        OR email = (
          SELECT lower(users.email) FROM identity.users
           WHERE users.id = platform.current_user_id()
        )
      )
      WITH CHECK (
        platform.is_privileged()
        OR email = (
          SELECT lower(users.email) FROM identity.users
           WHERE users.id = platform.current_user_id()
        )
      );
  END IF;
END
$$;

ALTER TABLE learning.student_objectives
  ADD COLUMN IF NOT EXISTS excluded_topic_ids uuid[] NOT NULL DEFAULT '{}'::uuid[];

CREATE TABLE IF NOT EXISTS platform.panel_access (
  user_id uuid PRIMARY KEY
    REFERENCES identity.users(id) ON DELETE CASCADE,
  areas text[] NOT NULL CHECK (cardinality(areas) > 0),
  granted_by uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON platform.panel_access TO app_runtime;
ALTER TABLE platform.panel_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.panel_access FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'platform' AND tablename = 'panel_access'
       AND policyname = 'panel_access_read'
  ) THEN
    CREATE POLICY panel_access_read ON platform.panel_access FOR SELECT
      USING (
        platform.is_privileged() OR user_id = platform.current_user_id()
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'platform' AND tablename = 'panel_access'
       AND policyname = 'panel_access_privileged_write'
  ) THEN
    CREATE POLICY panel_access_privileged_write ON platform.panel_access
      FOR ALL
      USING (platform.is_privileged())
      WITH CHECK (platform.is_privileged());
  END IF;
END
$$;
