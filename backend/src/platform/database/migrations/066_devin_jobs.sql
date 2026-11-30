-- Integração administrativa com Devin: jobs assíncronos, consumo e resultado auditáveis.
-- A chave do provedor nunca é persistida e somente ADMIN opera estas linhas.

CREATE TABLE platform.devin_jobs (
  id uuid PRIMARY KEY,
  requested_by uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('CONTENT_GAP_ANALYSIS', 'RESEARCH', 'ENGINEERING_TASK')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
  instructions text NOT NULL CHECK (char_length(instructions) BETWEEN 20 AND 12000),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN (
    'PENDING', 'STARTING', 'RUNNING', 'WAITING', 'SUCCEEDED', 'FAILED', 'CANCELLED'
  )),
  remote_session_id text UNIQUE,
  remote_url text,
  remote_status text,
  status_detail text,
  acus_consumed numeric(12,4) NOT NULL DEFAULT 0 CHECK (acus_consumed >= 0),
  structured_output jsonb,
  pull_requests jsonb NOT NULL DEFAULT '[]'::jsonb,
  error text CHECK (error IS NULL OR char_length(error) <= 1000),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX devin_jobs_created_idx ON platform.devin_jobs (created_at DESC);
CREATE INDEX devin_jobs_status_idx ON platform.devin_jobs (status, updated_at DESC);
CREATE TRIGGER set_devin_jobs_updated_at BEFORE UPDATE ON platform.devin_jobs
FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();

GRANT SELECT, INSERT, UPDATE ON platform.devin_jobs TO app_runtime;
ALTER TABLE platform.devin_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.devin_jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY devin_jobs_admin ON platform.devin_jobs
  USING (platform.current_role() = 'ADMIN')
  WITH CHECK (platform.current_role() = 'ADMIN');

ALTER TABLE platform.admin_actions DROP CONSTRAINT admin_actions_target_type_check;
ALTER TABLE platform.admin_actions ADD CONSTRAINT admin_actions_target_type_check
  CHECK (target_type IN ('USER', 'MESSAGE_REPORT', 'FEEDBACK', 'DEVIN_JOB'));
