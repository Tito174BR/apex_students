-- BR-AI-010: custo financeiro estimado do provedor que respondeu, em USD.
-- É métrica de operação; nunca entra na cota do aluno (que usa billed_tokens).
-- Aditiva e anulável: linhas antigas e imagens anteriores seguem válidas.

ALTER TABLE ai.usage_events
  ADD COLUMN IF NOT EXISTS estimated_cost_usd numeric(14, 8);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'usage_events_estimated_cost_check'
  ) THEN
    ALTER TABLE ai.usage_events
      ADD CONSTRAINT usage_events_estimated_cost_check
      CHECK (estimated_cost_usd IS NULL OR estimated_cost_usd >= 0);
  END IF;
END
$$;
