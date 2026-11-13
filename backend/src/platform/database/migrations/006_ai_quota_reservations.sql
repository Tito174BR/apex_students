CREATE TABLE ai.usage_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_key text NOT NULL UNIQUE,
  student_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  estimated_tokens integer NOT NULL CHECK (estimated_tokens > 0),
  status text NOT NULL DEFAULT 'RESERVED'
    CHECK (status IN ('RESERVED', 'SETTLED', 'RELEASED')),
  prompt_tokens integer,
  completion_tokens integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz
);

CREATE INDEX usage_reservations_student_idx
  ON ai.usage_reservations (student_id, status, created_at);

ALTER TABLE ai.usage_events
  ADD COLUMN IF NOT EXISTS reservation_id uuid
  REFERENCES ai.usage_reservations(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS usage_events_reservation_uq
  ON ai.usage_events (reservation_id)
  WHERE reservation_id IS NOT NULL;

ALTER TABLE ai.usage_reservations ENABLE ROW LEVEL SECURITY;
CREATE POLICY usage_reservations_service_access ON ai.usage_reservations
  FOR ALL USING (platform.is_privileged())
  WITH CHECK (platform.is_privileged());

GRANT SELECT, INSERT, UPDATE ON ai.usage_reservations TO app_runtime, app_worker;
GRANT UPDATE (reservation_id) ON ai.usage_events TO app_runtime, app_worker;
