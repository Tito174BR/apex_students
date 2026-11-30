-- Suporte (BR-SUPPORT-001 a 005): tickets abertos pela página pública /suporte e atendidos
-- no painel de admin. Quem está suspenso não consegue entrar, então o envio é anônimo
-- (e-mail de contato no ticket); a leitura é só do papel privilegiado.

CREATE TABLE platform.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_name text NOT NULL CHECK (char_length(requester_name) BETWEEN 2 AND 80),
  requester_email text NOT NULL CHECK (char_length(requester_email) <= 254),
  category text NOT NULL CHECK (category IN ('conta', 'pagamento', 'bug', 'denuncia', 'lgpd', 'outro')),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 3 AND 120),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'WAITING_USER', 'RESOLVED')),
  due_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_tickets_queue_idx ON platform.support_tickets (status, created_at);
CREATE INDEX support_tickets_email_idx ON platform.support_tickets (lower(requester_email));

CREATE TABLE platform.support_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id uuid NOT NULL REFERENCES platform.support_tickets(id) ON DELETE CASCADE,
  author text NOT NULL CHECK (author IN ('USER', 'ADMIN')),
  admin_id uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 2 AND 4000),
  emailed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_messages_ticket_idx ON platform.support_messages (ticket_id, created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON platform.support_tickets TO app_runtime;
GRANT SELECT, INSERT, DELETE ON platform.support_messages TO app_runtime;
ALTER TABLE platform.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.support_tickets FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.support_messages FORCE ROW LEVEL SECURITY;

CREATE POLICY support_tickets_privileged ON platform.support_tickets
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());
CREATE POLICY support_messages_privileged ON platform.support_messages
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());

-- Excluir a conta apaga os tickets feitos com o e-mail dela (LGPD).
CREATE POLICY support_tickets_owner_delete ON platform.support_tickets FOR DELETE
  USING (lower(requester_email) = (
    SELECT lower(email) FROM identity.users WHERE id = platform.current_user_id()));

-- A trilha de auditoria passa a registrar ações sobre tickets.
ALTER TABLE platform.admin_actions DROP CONSTRAINT admin_actions_target_type_check;
ALTER TABLE platform.admin_actions ADD CONSTRAINT admin_actions_target_type_check
  CHECK (target_type IN ('USER', 'MESSAGE_REPORT', 'FEEDBACK', 'SUPPORT_TICKET'));
