-- Tokens cobrados da cota = tokens usados × multiplicador do modelo (BR-AI-009).
-- prompt_tokens/completion_tokens continuam crus para custo e auditoria.
-- Linhas antigas ficam NULL e contam como prompt + completion.

ALTER TABLE ai.usage_events
  ADD COLUMN IF NOT EXISTS billed_tokens integer;

ALTER TABLE ai.usage_events
  ADD CONSTRAINT usage_events_billed_tokens_check
  CHECK (billed_tokens IS NULL OR billed_tokens >= 0);
