-- Persisted tutor conversation metadata for the authenticated-user API.

ALTER TABLE ai.conversations
  ADD COLUMN context jsonb CHECK (context IS NULL OR jsonb_typeof(context) = 'object'),
  ADD COLUMN archived_at timestamptz;

CREATE INDEX conversations_student_active_idx
  ON ai.conversations (student_id, updated_at DESC)
  WHERE archived_at IS NULL;
