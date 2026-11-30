-- Portão do closed beta (BR-BETA-006): ligado, só entra quem tem convite aberto ou é da
-- equipe. Uma linha só; o painel liga/desliga com motivo auditado e a equipe também pode
-- mudar por SQL, como dona da tabela:
--   UPDATE platform.closed_beta_gate SET enabled = true, reason = '...';

CREATE TABLE platform.closed_beta_gate (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  reason text CHECK (reason IS NULL OR char_length(reason) <= 500),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES identity.users(id) ON DELETE SET NULL
);
INSERT INTO platform.closed_beta_gate (id) VALUES (true);

CREATE TRIGGER closed_beta_gate_touch BEFORE UPDATE ON platform.closed_beta_gate
  FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();

GRANT SELECT, UPDATE (enabled, reason, updated_by) ON platform.closed_beta_gate TO app_runtime;
-- Sem FORCE: a dona da tabela muda por SQL sem GUC; a API (app_runtime) segue as políticas.
ALTER TABLE platform.closed_beta_gate ENABLE ROW LEVEL SECURITY;
CREATE POLICY closed_beta_gate_read ON platform.closed_beta_gate FOR SELECT USING (true);
CREATE POLICY closed_beta_gate_privileged_update ON platform.closed_beta_gate FOR UPDATE
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());
