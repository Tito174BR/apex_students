-- Modelos versionados de previsão de acerto (BR-STUDY-013). Treinar grava
-- CANDIDATE; só uma pessoa ADMIN promove a ACTIVE (registrada em promoted_by).

CREATE TABLE learning.prediction_models (
  version text PRIMARY KEY CHECK (version ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
  kind text NOT NULL CHECK (kind = 'topic-correctness'),
  features jsonb NOT NULL CHECK (jsonb_typeof(features) = 'array'),
  bias double precision NOT NULL,
  weights jsonb NOT NULL CHECK (
    jsonb_typeof(weights) = 'array'
    AND jsonb_array_length(weights) = jsonb_array_length(features)
  ),
  metrics jsonb NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  status text NOT NULL DEFAULT 'CANDIDATE'
    CHECK (status IN ('CANDIDATE', 'ACTIVE', 'RETIRED')),
  trained_at timestamptz NOT NULL DEFAULT now(),
  promoted_at timestamptz,
  promoted_by uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  CONSTRAINT prediction_models_promotion_check
    CHECK (status = 'CANDIDATE' OR promoted_at IS NOT NULL)
);
CREATE UNIQUE INDEX prediction_models_one_active_uq
  ON learning.prediction_models (kind) WHERE status = 'ACTIVE';

GRANT SELECT, INSERT, UPDATE ON learning.prediction_models TO app_runtime;
ALTER TABLE learning.prediction_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.prediction_models FORCE ROW LEVEL SECURITY;
CREATE POLICY prediction_models_read ON learning.prediction_models FOR SELECT
  USING (status = 'ACTIVE' OR platform.is_privileged());
CREATE POLICY prediction_models_service_insert ON learning.prediction_models FOR INSERT
  WITH CHECK (platform.current_role() = 'SERVICE' AND status = 'CANDIDATE');
CREATE POLICY prediction_models_service_update ON learning.prediction_models FOR UPDATE
  USING (platform.current_role() = 'SERVICE')
  WITH CHECK (platform.current_role() = 'SERVICE');
