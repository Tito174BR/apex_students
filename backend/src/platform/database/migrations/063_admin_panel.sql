-- Painel de admin (BR-ADMIN-001 a 006): trilha de auditoria das ações, triagem de feedback
-- e de denúncias e leitura das mensagens denunciadas.

-- Toda ação do painel fica registrada, com quem fez, em quem e por quê. Só leitura e
-- inclusão: ninguém edita nem apaga a trilha pela aplicação.
CREATE TABLE platform.admin_actions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action ~ '^[A-Z_]{3,40}$'),
  target_type text NOT NULL CHECK (target_type IN ('USER', 'MESSAGE_REPORT', 'FEEDBACK')),
  target_id text NOT NULL,
  reason text CHECK (reason IS NULL OR char_length(reason) <= 200),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_actions_created_idx ON platform.admin_actions (created_at DESC);
CREATE INDEX admin_actions_target_idx ON platform.admin_actions (target_type, target_id);

GRANT SELECT, INSERT ON platform.admin_actions TO app_runtime;
ALTER TABLE platform.admin_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.admin_actions FORCE ROW LEVEL SECURITY;
CREATE POLICY admin_actions_privileged ON platform.admin_actions
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());

-- Triagem do feedback.
ALTER TABLE platform.feedback
  ADD COLUMN status text NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'READ', 'RESOLVED')),
  ADD COLUMN handled_by uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  ADD COLUMN handled_at timestamptz;
CREATE INDEX feedback_status_idx ON platform.feedback (status, created_at DESC);
GRANT UPDATE ON platform.feedback TO app_runtime;
CREATE POLICY feedback_privileged_update ON platform.feedback FOR UPDATE
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());

-- Triagem das denúncias de mensagem.
ALTER TABLE social.message_reports
  ADD COLUMN resolved_at timestamptz,
  ADD COLUMN resolved_by uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  ADD COLUMN resolution text CHECK (resolution IN ('DISMISSED', 'AUTHOR_SUSPENDED'));
CREATE INDEX message_reports_open_idx ON social.message_reports (created_at DESC)
  WHERE resolved_at IS NULL;
CREATE POLICY message_reports_privileged ON social.message_reports
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());

-- Quem modera lê a mensagem denunciada (a política normal só deixa ler a participantes).
CREATE POLICY messages_privileged_read ON social.messages FOR SELECT
  USING (platform.is_privileged());

-- Reativar uma conta suspensa remove o registro do banimento e o hash do e-mail
-- (a política de ambas as tabelas só deixa o papel privilegiado agir).
GRANT UPDATE, DELETE ON identity.account_bans TO app_runtime;
GRANT DELETE ON identity.banned_emails TO app_runtime;
