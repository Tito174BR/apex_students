-- BR-AI-011: resumo acumulado das mensagens que saíram da janela do tutor.
-- `summary_covers` = quantas mensagens USER/ASSISTANT (em message_order) o resumo cobre.
-- Aditiva e anulável: conversas antigas seguem sem resumo; RLS da tabela vale igual.

ALTER TABLE ai.conversations
  ADD COLUMN IF NOT EXISTS summary text,
  ADD COLUMN IF NOT EXISTS summary_covers integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'conversations_summary_check'
  ) THEN
    ALTER TABLE ai.conversations
      ADD CONSTRAINT conversations_summary_check
      CHECK (summary_covers >= 0 AND (summary IS NULL OR char_length(summary) <= 2000));
  END IF;
END
$$;
