-- Tempo até resolver (BR-ADMIN-007): o ticket passa a guardar quando foi resolvido.
ALTER TABLE platform.support_tickets ADD COLUMN resolved_at timestamptz;
UPDATE platform.support_tickets SET resolved_at = updated_at WHERE status = 'RESOLVED';
CREATE INDEX support_tickets_resolved_idx ON platform.support_tickets (resolved_at)
  WHERE resolved_at IS NOT NULL;
