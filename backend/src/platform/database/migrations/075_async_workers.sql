-- Durable multi-tenant job queue used by the API and the isolated worker.
-- Existing jobs remain quarantined because organization_id/owner_user_id stay NULL.

ALTER TABLE platform.outbox_jobs
  ADD COLUMN IF NOT EXISTS queue_name text NOT NULL DEFAULT 'default',
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES identity.organizations(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS owner_user_id uuid REFERENCES identity.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS priority smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS timeout_ms integer NOT NULL DEFAULT 330000,
  ADD COLUMN IF NOT EXISTS progress smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS progress_message text,
  ADD COLUMN IF NOT EXISTS result jsonb,
  ADD COLUMN IF NOT EXISTS lease_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS started_at timestamptz,
  ADD COLUMN IF NOT EXISTS finished_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancel_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS dead_lettered_at timestamptz;

ALTER TABLE platform.outbox_jobs
  ADD CONSTRAINT outbox_jobs_priority_check CHECK (priority BETWEEN -100 AND 100),
  ADD CONSTRAINT outbox_jobs_timeout_check CHECK (timeout_ms BETWEEN 1000 AND 900000),
  ADD CONSTRAINT outbox_jobs_progress_check CHECK (progress BETWEEN 0 AND 100),
  ADD CONSTRAINT outbox_jobs_payload_object_check CHECK (jsonb_typeof(payload) = 'object'),
  ADD CONSTRAINT outbox_jobs_result_object_check CHECK (result IS NULL OR jsonb_typeof(result) = 'object');

-- 003_product_foundation criou um índice com este nome só por (job_type, idempotency_key);
-- o novo, por fila/tenant e só para jobs vivos, o substitui.
DROP INDEX IF EXISTS platform.outbox_jobs_idempotency_uq;
CREATE UNIQUE INDEX outbox_jobs_idempotency_uq
  ON platform.outbox_jobs(queue_name, job_type, organization_id, owner_user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL AND status IN ('PENDING','PROCESSING');
CREATE INDEX outbox_jobs_queue_claim_idx
  ON platform.outbox_jobs(queue_name, priority DESC, available_at, created_at)
  WHERE status = 'PENDING';
CREATE INDEX outbox_jobs_owner_recent_idx
  ON platform.outbox_jobs(organization_id, owner_user_id, created_at DESC)
  WHERE organization_id IS NOT NULL AND owner_user_id IS NOT NULL;
CREATE INDEX outbox_jobs_lease_idx
  ON platform.outbox_jobs(queue_name, lease_expires_at)
  WHERE status = 'PROCESSING';
CREATE INDEX outbox_jobs_dead_letter_idx
  ON platform.outbox_jobs(queue_name, dead_lettered_at DESC)
  WHERE dead_lettered_at IS NOT NULL;

ALTER TABLE platform.outbox_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.outbox_jobs FORCE ROW LEVEL SECURITY;

CREATE POLICY outbox_jobs_owner_read ON platform.outbox_jobs FOR SELECT
  USING (
    organization_id = platform.current_organization_id()
    AND owner_user_id = platform.current_user_id()
    AND platform.is_current_org_member()
  );
CREATE POLICY outbox_jobs_owner_insert ON platform.outbox_jobs FOR INSERT
  WITH CHECK (
    organization_id = platform.current_organization_id()
    AND owner_user_id = platform.current_user_id()
    AND platform.is_current_org_member()
  );
CREATE POLICY outbox_jobs_owner_cancel ON platform.outbox_jobs FOR UPDATE
  USING (
    organization_id = platform.current_organization_id()
    AND owner_user_id = platform.current_user_id()
    AND platform.is_current_org_member()
  )
  WITH CHECK (
    organization_id = platform.current_organization_id()
    AND owner_user_id = platform.current_user_id()
    AND platform.is_current_org_member()
  );
CREATE POLICY outbox_jobs_worker_all ON platform.outbox_jobs FOR ALL
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());

GRANT SELECT, INSERT, UPDATE ON platform.outbox_jobs TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON platform.outbox_jobs TO app_worker;

COMMENT ON TABLE platform.outbox_jobs IS
  'Durable queue. API sees only jobs owned by the authenticated tenant/user; app_worker claims with SKIP LOCKED.';
COMMENT ON COLUMN platform.outbox_jobs.dead_lettered_at IS
  'Non-null only after max_attempts is exhausted; payload remains server-only.';
