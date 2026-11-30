-- Closed beta (BR-BETA-002 a 005): convite por e-mail feito no painel. Quem tem conta
-- com o e-mail convidado já verificado participa enquanto o convite estiver aberto;
-- encerrar (uma pessoa ou o grupo todo) só preenche ended_at, o histórico fica.

CREATE TABLE identity.closed_beta_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = lower(email) AND char_length(email) BETWEEN 3 AND 254),
  invited_by uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  invited_at timestamptz NOT NULL DEFAULT now(),
  welcome_seen_at timestamptz,
  ended_at timestamptz,
  ended_by uuid REFERENCES identity.users(id) ON DELETE SET NULL
);
-- Um convite aberto por e-mail; depois de encerrado pode ser convidado de novo.
CREATE UNIQUE INDEX closed_beta_invites_open_email_idx
  ON identity.closed_beta_invites (email) WHERE ended_at IS NULL;
CREATE INDEX closed_beta_invites_invited_idx ON identity.closed_beta_invites (invited_at DESC);

GRANT SELECT, INSERT, UPDATE ON identity.closed_beta_invites TO app_runtime;
ALTER TABLE identity.closed_beta_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.closed_beta_invites FORCE ROW LEVEL SECURITY;

-- A própria conta lê e marca a boas-vindas do convite do seu e-mail; o painel faz o resto.
CREATE POLICY closed_beta_invites_read ON identity.closed_beta_invites FOR SELECT
  USING (platform.is_privileged() OR email = (
    SELECT lower(email) FROM identity.users WHERE id = platform.current_user_id()));
CREATE POLICY closed_beta_invites_privileged_insert ON identity.closed_beta_invites FOR INSERT
  WITH CHECK (platform.is_privileged());
CREATE POLICY closed_beta_invites_update ON identity.closed_beta_invites FOR UPDATE
  USING (platform.is_privileged() OR email = (
    SELECT lower(email) FROM identity.users WHERE id = platform.current_user_id()))
  WITH CHECK (platform.is_privileged() OR email = (
    SELECT lower(email) FROM identity.users WHERE id = platform.current_user_id()));

ALTER TABLE platform.admin_actions DROP CONSTRAINT admin_actions_target_type_check;
ALTER TABLE platform.admin_actions ADD CONSTRAINT admin_actions_target_type_check
  CHECK (target_type IN ('USER', 'MESSAGE_REPORT', 'FEEDBACK', 'SUPPORT_TICKET', 'CLOSED_BETA'));
