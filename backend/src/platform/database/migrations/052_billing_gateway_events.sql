CREATE TABLE billing.gateway_events (
  id uuid PRIMARY KEY,
  subscription_id uuid NOT NULL
    REFERENCES billing.subscriptions(id) ON DELETE CASCADE,
  processed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX gateway_events_subscription_idx
  ON billing.gateway_events(subscription_id,processed_at DESC);

GRANT SELECT,INSERT ON billing.gateway_events TO app_runtime;

ALTER TABLE billing.gateway_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing.gateway_events FORCE ROW LEVEL SECURITY;

CREATE POLICY gateway_events_service ON billing.gateway_events
  USING (platform.is_privileged())
  WITH CHECK (platform.is_privileged());
