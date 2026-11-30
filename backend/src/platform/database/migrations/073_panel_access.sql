-- BR-ADMIN-007: acesso ao painel por área, dado no próprio painel. Conta ADMIN continua
-- com tudo (só via `npm run admin:promote`); as demais entram só nas áreas listadas aqui.
CREATE TABLE platform.panel_access (
  user_id uuid PRIMARY KEY REFERENCES identity.users(id) ON DELETE CASCADE,
  areas text[] NOT NULL CHECK (cardinality(areas) > 0),
  granted_by uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON platform.panel_access TO app_runtime;
ALTER TABLE platform.panel_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.panel_access FORCE ROW LEVEL SECURITY;
-- A própria conta lê as suas áreas (o login precisa saber); só o painel escreve.
CREATE POLICY panel_access_read ON platform.panel_access FOR SELECT
  USING (platform.is_privileged() OR user_id = platform.current_user_id());
CREATE POLICY panel_access_privileged_write ON platform.panel_access FOR ALL
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());
